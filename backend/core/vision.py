import io
import threading
from dataclasses import dataclass, field
from typing import Optional
from PIL import Image
from core.config import settings

VALID_CLASSES = {"pothole", "overflowing", "garbage_pile", "full"}

_model_lock = threading.Lock()
_model = None


@dataclass
class DetectionResult:
    detected_issue: Optional[str]
    confidence: float = 0.0
    detections: list[dict] = field(default_factory=list)


def get_yolo_model():
    """Lazily load and cache the YOLOv8 model instance."""
    global _model
    if _model is None:
        with _model_lock:
            if _model is None:
                from ultralytics import YOLO

                _model = YOLO(settings.YOLO_MODEL_PATH)
    return _model


def validate_image_bytes(image_bytes: bytes) -> Image.Image:
    """Decode and validate raw uploaded bytes as an RGB PIL Image."""
    if not image_bytes:
        raise ValueError("Uploaded file is empty")
    try:
        with Image.open(io.BytesIO(image_bytes)) as img:
            img.verify()
        rgb_image = Image.open(io.BytesIO(image_bytes)).convert("RGB")
        return rgb_image
    except Exception as exc:
        raise ValueError(f"Invalid image file: {exc}") from exc


def detect_infrastructure_issue(
    image_bytes: bytes, conf_threshold: Optional[float] = None
) -> DetectionResult:
    """Run YOLOv8 object detection on image bytes and return the top valid issue."""
    threshold = (
        conf_threshold
        if conf_threshold is not None
        else settings.YOLO_CONFIDENCE_THRESHOLD
    )
    image = validate_image_bytes(image_bytes)
    model = get_yolo_model()
    results = model.predict(image, conf=threshold, verbose=False)

    detected_issue: Optional[str] = None
    max_conf = 0.0
    detections: list[dict] = []

    if results:
        boxes = results[0].boxes
        for box in boxes:
            cls_name = model.names[int(box.cls[0])]
            conf = float(box.conf[0])
            detections.append({"class": cls_name, "confidence": round(conf, 4)})
            if cls_name in VALID_CLASSES and conf >= threshold and conf > max_conf:
                max_conf = conf
                detected_issue = cls_name

    return DetectionResult(
        detected_issue=detected_issue,
        confidence=round(max_conf, 4),
        detections=detections,
    )
