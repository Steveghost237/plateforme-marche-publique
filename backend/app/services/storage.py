"""Stockage des images uploadées.

Render (plan gratuit) a un filesystem éphémère : les fichiers écrits dans
uploads/ sont effacés à chaque redéploiement. Si CLOUDINARY_URL est définie,
les images partent sur Cloudinary (tier gratuit) et l'URL absolue est stockée
en base. Sinon fallback disque local (dev)."""
import io
import os
import uuid
from fastapi import HTTPException, UploadFile

UPLOADS_ROOT = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))), "uploads")
IMG_EXT = (".jpg", ".jpeg", ".jfif", ".pjpeg", ".pjp", ".png", ".webp", ".gif", ".avif", ".bmp")
IMG_MAX = 5 * 1024 * 1024  # 5 Mo


def chemin_local(image_url: str):
    """Chemin disque d'une URL /uploads/... (pour nettoyage/vérification)."""
    if not image_url or not image_url.startswith("/uploads/"):
        return None
    return os.path.join(UPLOADS_ROOT, *image_url.split("/")[2:])


def image_disponible(image_url: str) -> bool:
    """L'image est-elle réellement servie ? URL externe : oui ;
    /uploads/ locale : seulement si le fichier existe encore sur le disque."""
    if not image_url:
        return False
    if image_url.startswith("http://") or image_url.startswith("https://"):
        return True
    local = chemin_local(image_url)
    return bool(local and os.path.exists(local))


async def save_image(file: UploadFile, sous_dossier: str) -> str:
    """Sauvegarde une image et retourne son URL publique.
    Cloudinary si configuré, sinon fichier local /uploads/<sous_dossier>/."""
    ext = os.path.splitext(file.filename or "")[1].lower() or ".jpg"
    if ext not in IMG_EXT:
        raise HTTPException(400, f"Format image non supporté ({ext or 'aucun'}) — utilisez jpg, png, webp, gif, avif ou bmp")
    contents = await file.read()
    if len(contents) > IMG_MAX:
        raise HTTPException(400, "Image trop lourde (max 5 Mo)")
    if os.getenv("CLOUDINARY_URL"):
        import cloudinary.uploader
        res = cloudinary.uploader.upload(
            io.BytesIO(contents),
            folder=f"comebuy/{sous_dossier}",
            resource_type="image",
        )
        return res["secure_url"]
    dossier = os.path.join(UPLOADS_ROOT, sous_dossier)
    os.makedirs(dossier, exist_ok=True)
    fname = f"{uuid.uuid4().hex}{ext}"
    with open(os.path.join(dossier, fname), "wb") as f:
        f.write(contents)
    return f"/uploads/{sous_dossier}/{fname}"
