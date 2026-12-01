# POWIĄZANIA
# Cel: jednorazowo (i po awarii) tworzy brakujące obrazki do udostępnień company_<id>_main_<n>.og.jpg (1200x630 JPEG)
#   ze zdjęć głównych firm w backend/static/images. Nowe zdjęcia dostają je od razu w image_utils.save_image_to_disk.
# Przy zmianie: uruchamiany ręcznie na serwerze po deployu: venv/bin/python backend/og_backfill.py [--wszystkie].
# AUTO używany przez: nikt nie importuje (punkt wejścia: skrypt/cron/CLI - patrz Cel)
# /POWIĄZANIA
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from image_utils import IMAGES_DIR, make_og_jpeg, og_path  # noqa: E402


def main() -> None:
    wszystkie = "--wszystkie" in sys.argv
    zrodla = sorted(IMAGES_DIR.glob("company_*_main_*.webp"))
    zrobione = pominiete = bledy = 0
    for src in zrodla:
        out = og_path(src)
        if not wszystkie and out.exists() and out.stat().st_mtime >= src.stat().st_mtime:
            pominiete += 1
            continue
        try:
            make_og_jpeg(src)
            zrobione += 1
        except Exception as e:
            bledy += 1
            print(f"BLAD {src.name}: {e}")
    print(f"zdjęcia główne: {len(zrodla)}, utworzone: {zrobione}, aktualne (pominięte): {pominiete}, błędy: {bledy}")


if __name__ == "__main__":
    main()
