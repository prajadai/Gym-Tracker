import logging
import smtplib
import ssl
from email.message import EmailMessage

from app.config import settings


def send_reset_email(recipient: str, token: str):
    message = EmailMessage()
    message["From"] = settings.SMTP_FROM
    message["To"] = recipient
    message["Subject"] = "Reset your NextRep password"
    link = settings.RESET_FRONTEND_URL.rstrip("/") + "/#reset=" + token
    message.set_content(f"Use this link within 15 minutes to reset your NextRep password.\n\n{link}\n\n"
                        "If you did not request this, you can ignore this email.")
    try:
        with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=10) as smtp:
            smtp.starttls(context=ssl.create_default_context())
            if settings.SMTP_USERNAME:
                smtp.login(settings.SMTP_USERNAME, settings.SMTP_PASSWORD)
            smtp.send_message(message)
    except (OSError, smtplib.SMTPException):
        logging.getLogger(__name__).error("Password recovery email delivery failed")
