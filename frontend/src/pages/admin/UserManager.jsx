import { useState, useCallback, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import axios from "axios";
import { useToast } from "../../components/ui/toast-context";
import {
  Users,
  Shield,
  Pencil,
  Trash2,
  Save,
  X,
  ChevronDown,
} from "lucide-react";
import Button from "../../components/ui/Button";
import Card from "../../components/ui/Card";
import { API_URL } from "../../lib/api";

const DEPARTMENTS = [
  "Roads Dept",
  "Sanitation Dept",
  "Parks Dept",
  "Water Dept",
];

export default function UserManager() {
  const [users, setUsers] = useState([]);
  const [newUser, setNewUser] = useState({
    username: "",
    password: "",
    role: "dept_admin",
    department: "Roads Dept",
  });
  const [editingUser, setEditingUser] = useState(null);
  const [editForm, setEditForm] = useState({});
  const [confirmDelete, setConfirmDelete] = useState(null);

  const { toast } = useToast();
  const navigate = useNavigate();
  const token = localStorage.getItem("token");

  const fetchUsers = useCallback(async () => {
    try {
      const res = await axios.get(`${API_URL}/admin/users`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      setUsers(res.data);
    } catch (err) {
      if (err.response?.status === 401) {
        localStorage.clear();
        navigate("/admin");
        return;
      }
      toast.error("Failed to load users.");
    }
  }, [token, toast, navigate]);

  useEffect(() => {
    let active = true;
    axios
      .get(`${API_URL}/admin/users`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      .then((res) => {
        if (active) setUsers(res.data);
      })
      .catch((err) => {
        if (!active) return;
        if (err.response?.status === 401) {
          localStorage.clear();
          navigate("/admin");
          return;
        }
        toast.error("Failed to load users.");
      });
    return () => {
      active = false;
    };
  }, [token, toast, navigate]);

  const handleCreateUser = async (e) => {
    e.preventDefault();
    try {
      await axios.post(`${API_URL}/admin/create-user`, newUser, {
        headers: { Authorization: `Bearer ${token}` },
      });
      toast.success("New personnel added successfully.");
      setNewUser({
        username: "",
        password: "",
        role: "dept_admin",
        department: "Roads Dept",
      });
      fetchUsers();
    } catch {
      toast.error("Failed to create user. ID may exist.");
    }
  };

  const handleDeleteUser = async (username) => {
    try {
      await axios.delete(`${API_URL}/admin/user/${username}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      setUsers((prev) => prev.filter((u) => u.username !== username));
      setConfirmDelete(null);
      toast.info("User deleted.");
    } catch {
      toast.error("Failed to delete user.");
    }
  };

  const startEditing = (user) => {
    setConfirmDelete(null);
    setEditingUser(user.username);
    setEditForm({ ...user, password: "" });
  };

  const handleUpdateUser = async () => {
    try {
      const updateData = {};
      if (editForm.password) updateData.password = editForm.password;
      const original = users.find((u) => u.username === editingUser);
      if (original && editForm.department !== original.department) {
        updateData.department = editForm.department;
      }

      await axios.patch(`${API_URL}/admin/user/${editingUser}`, updateData, {
        headers: { Authorization: `Bearer ${token}` },
      });
      setEditingUser(null);
      fetchUsers();
      toast.success("User updated successfully.");
    } catch {
      toast.error("Failed to update user.");
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-slate-900 tracking-tight">
          Personnel Management
        </h2>
        <p className="text-slate-500 text-sm">
          Manage system access, department scopes, and roles.
        </p>
      </div>

      <div className="grid lg:grid-cols-3 gap-6 items-start">
        <Card className="p-6">
          <h3 className="text-slate-900 font-bold text-base mb-5 flex items-center gap-2 border-b border-slate-100 pb-3">
            <Shield size={18} className="text-[#006DB7]" /> Add New Personnel
          </h3>
          <form onSubmit={handleCreateUser} className="space-y-4">
            <div>
              <label className="text-xs font-semibold text-slate-600 uppercase block mb-1.5">
                Employee ID
              </label>
              <input
                className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl text-sm outline-none focus:bg-white focus:border-[#006DB7]"
                value={newUser.username}
                onChange={(e) =>
                  setNewUser({ ...newUser, username: e.target.value })
                }
                placeholder="EMP-001"
                required
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600 uppercase block mb-1.5">
                Password
              </label>
              <input
                className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl text-sm outline-none focus:bg-white focus:border-[#006DB7]"
                type="password"
                value={newUser.password}
                onChange={(e) =>
                  setNewUser({ ...newUser, password: e.target.value })
                }
                placeholder="••••••••"
                required
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600 uppercase block mb-1.5">
                Department
              </label>
              <div className="relative">
                <select
                  className="w-full bg-slate-50 border border-slate-200 p-2.5 pr-8 rounded-xl text-sm outline-none appearance-none focus:bg-white focus:border-[#006DB7]"
                  value={newUser.department}
                  onChange={(e) =>
                    setNewUser({ ...newUser, department: e.target.value })
                  }
                >
                  {DEPARTMENTS.map((dept) => (
                    <option key={dept} value={dept}>
                      {dept}
                    </option>
                  ))}
                </select>
                <ChevronDown className="absolute right-3 top-3 w-4 h-4 text-slate-500 pointer-events-none" />
              </div>
            </div>
            <Button type="submit" size="md" className="w-full">
              <Users size={16} /> Create User Account
            </Button>
          </form>
        </Card>

        <Card className="lg:col-span-2 overflow-hidden">
          <div className="p-5 border-b border-slate-100">
            <h3 className="text-slate-900 font-bold text-base flex items-center gap-2">
              <Users size={18} className="text-[#006DB7]" /> Active Personnel (
              {users.length})
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="px-6 py-3.5 font-semibold">User / ID</th>
                  <th className="px-6 py-3.5 font-semibold">Department</th>
                  <th className="px-6 py-3.5 font-semibold text-right">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((user) => (
                  <tr key={user.username} className="hover:bg-slate-50/70">
                    <td className="px-6 py-4">
                      {editingUser === user.username ? (
                        <div className="flex flex-col gap-1.5">
                          <span className="font-bold text-slate-500">
                            {user.username}
                          </span>
                          <input
                            type="password"
                            placeholder="New Password"
                            className="text-xs border border-slate-300 rounded-lg p-1.5"
                            value={editForm.password}
                            onChange={(e) =>
                              setEditForm({
                                ...editForm,
                                password: e.target.value,
                              })
                            }
                          />
                        </div>
                      ) : (
                        <span className="font-bold text-slate-800">
                          {user.username}
                        </span>
                      )}
                    </td>
                    <td className="px-6 py-4">
                      {editingUser === user.username ? (
                        <select
                          className="bg-white border border-slate-300 p-1.5 rounded-lg text-xs w-full"
                          value={editForm.department || "Roads Dept"}
                          onChange={(e) =>
                            setEditForm({
                              ...editForm,
                              department: e.target.value,
                            })
                          }
                        >
                          {DEPARTMENTS.map((dept) => (
                            <option key={dept} value={dept}>
                              {dept}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="inline-block px-2.5 py-1 rounded-full bg-blue-50 text-[#006DB7] text-xs font-semibold border border-blue-100">
                          {user.department || "Super Admin"}
                        </span>
                      )}
                    </td>
                    <td className="px-6 py-4 text-right">
                      <div className="flex items-center justify-end gap-2">
                        {editingUser === user.username ? (
                          <>
                            <button
                              onClick={handleUpdateUser}
                              className="text-emerald-600 hover:bg-emerald-50 p-1.5 rounded-lg transition-colors"
                              title="Save"
                            >
                              <Save size={16} />
                            </button>
                            <button
                              onClick={() => setEditingUser(null)}
                              className="text-slate-500 hover:bg-slate-100 p-1.5 rounded-lg transition-colors"
                              title="Cancel"
                            >
                              <X size={16} />
                            </button>
                          </>
                        ) : user.role !== "super_admin" ? (
                          confirmDelete === user.username ? (
                            <>
                              <button
                                onClick={() => handleDeleteUser(user.username)}
                                className="px-2.5 py-1 text-xs font-semibold bg-red-600 text-white rounded-lg hover:bg-red-700"
                              >
                                Confirm
                              </button>
                              <button
                                onClick={() => setConfirmDelete(null)}
                                className="px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg"
                              >
                                Cancel
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                onClick={() => startEditing(user)}
                                className="text-[#006DB7] hover:bg-blue-50 p-1.5 rounded-lg transition-colors"
                                title="Edit"
                              >
                                <Pencil size={16} />
                              </button>
                              <button
                                onClick={() => setConfirmDelete(user.username)}
                                className="text-red-600 hover:bg-red-50 p-1.5 rounded-lg transition-colors"
                                title="Delete"
                              >
                                <Trash2 size={16} />
                              </button>
                            </>
                          )
                        ) : (
                          <span className="text-xs text-slate-400">Protected</span>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </div>
  );
}
