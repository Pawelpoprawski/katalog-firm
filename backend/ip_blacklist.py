# POWIĄZANIA
# Cel: middleware blokujący IP z czarnej listy (data/ip_blacklist.txt) + dodawanie/usuwanie.
# Przy zmianie: IP klienta zza Cloudflare/nginx; zarządzanie z panelu admina (AdminReviews).
# AUTO używany przez: backend/main.py, backend/routers/admin.py
# /POWIĄZANIA
"""
IP Blacklist Middleware

Blocks requests from blacklisted IP addresses.
"""
import threading
from pathlib import Path
from fastapi import Request, HTTPException, status
from fastapi.responses import JSONResponse
import logging

logger = logging.getLogger(__name__)

# Path to blacklist file
BLACKLIST_FILE = Path(__file__).parent / "data" / "ip_blacklist.txt"
_blacklist_lock = threading.Lock()


def load_blacklist() -> set[str]:
    """Load blacklisted IPs from file."""
    if not BLACKLIST_FILE.exists():
        return set()
    
    blacklist = set()
    try:
        with open(BLACKLIST_FILE, "r", encoding="utf-8") as f:
            for line in f:
                line = line.strip()
                # Skip empty lines and comments (lines starting with #)
                if line and not line.startswith("#"):
                    blacklist.add(line)
    except Exception as e:
        logger.error(f"Failed to load IP blacklist: {e}")
    
    return blacklist


def get_client_ip(request: Request) -> str:
    """Prawdziwe IP odwiedzającego: CF-Connecting-IP (Cloudflare) -> X-Real-IP (nginx, od 17.11.2026 z real_ip
    za Cloudflare) -> ostatni wpis X-Forwarded-For. Pierwszego wpisu XFF NIE bierzemy - klient może go podrobić
    i obejść blokadę."""
    for h in ("cf-connecting-ip", "x-real-ip"):
        v = request.headers.get(h, "").strip()
        if v:
            return v
    xff = [ip.strip() for ip in request.headers.get("x-forwarded-for", "").split(",") if ip.strip()]
    if xff:
        return xff[-1]
    return request.client.host if request.client else "unknown"


async def ip_blacklist_middleware(request: Request, call_next):
    """Middleware to block requests from blacklisted IPs."""
    client_ip = get_client_ip(request)
    blacklist = load_blacklist()
    
    if client_ip in blacklist:
        logger.warning(f"Blocked request from blacklisted IP: {client_ip}")
        return JSONResponse(
            status_code=status.HTTP_403_FORBIDDEN,
            content={"detail": "Dostęp zablokowany. Skontaktuj się z administratorem."}
        )
    
    response = await call_next(request)
    return response


def add_ip_to_blacklist(ip_address: str) -> bool:
    """Add an IP address to the blacklist file (thread-safe)."""
    with _blacklist_lock:
        try:
            BLACKLIST_FILE.parent.mkdir(parents=True, exist_ok=True)

            blacklist = load_blacklist()
            if ip_address in blacklist:
                return False

            with open(BLACKLIST_FILE, "a", encoding="utf-8") as f:
                f.write(f"\n{ip_address}")

            logger.info(f"Added IP to blacklist: {ip_address}")
            return True
        except Exception as e:
            logger.error(f"Failed to add IP to blacklist: {e}")
            return False


def remove_ip_from_blacklist(ip_address: str) -> bool:
    """Remove an IP address from the blacklist file (thread-safe)."""
    with _blacklist_lock:
        try:
            blacklist = load_blacklist()
            if ip_address not in blacklist:
                return False

            blacklist.remove(ip_address)

            with open(BLACKLIST_FILE, "w", encoding="utf-8") as f:
                f.write("# IP Blacklist Management\n# Add one IP address per line.\n# Lines starting with # are comments.\n\n")
                for ip in sorted(blacklist):
                    f.write(f"{ip}\n")

            logger.info(f"Removed IP from blacklist: {ip_address}")
            return True
        except Exception as e:
            logger.error(f"Failed to remove IP from blacklist: {e}")
            return False
