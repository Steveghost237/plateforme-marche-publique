from pydantic_settings import BaseSettings
from typing import List

class Settings(BaseSettings):
    APP_NAME: str = "Marché en Ligne"
    DEBUG: bool = False
    ALLOWED_ORIGINS: List[str] = ["http://localhost:5173"]
    DATABASE_URL: str = "postgresql://postgres:postgres@localhost:5432/marche_db"
    SECRET_KEY: str = "changez-cette-cle-en-production-minimum-32-chars"
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60
    REFRESH_TOKEN_EXPIRE_DAYS: int = 30
    AT_USERNAME: str = "sandbox"
    AT_API_KEY: str = ""
    CODINGMAILER_URL: str = "https://codingmailer.onrender.com/send-email"
    COMEBUY_ADMIN_EMAIL: str = "wibchallenge@gmail.com"
    GMAIL_USER: str = "wibchallenge@gmail.com"
    GMAIL_APP_PASSWORD: str = ""
    RESEND_API_KEY: str = ""
    BREVO_API_KEY: str = ""
    BREVO_SENDER_EMAIL: str = "wibchallenge@gmail.com"
    EMAIL_SIMULATION: bool = False  # True en local : emails "envoyés" dans la console
    FRONTEND_URL: str = "http://localhost:5173"  # URL frontend pour liens dans emails

    class Config:
        env_file = ".env"
        extra = "ignore"

settings = Settings()
