"""공개 저장소 검사. 문제가 하나라도 있으면 종료 코드 1로 끝난다.

  python scripts/check_public.py            원본과 빌드 결과(_site)를 모두 검사
  python scripts/check_public.py --source   원본만 검사 (빌드 전)

이 저장소만 있으면 실행된다. 추가로 설치할 것은 없다.
결과가 공개 로그에 남으므로, 찾은 내용은 출력하지 않고 위치와 종류만 알린다.
"""

import argparse
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BUILD = "_site"
SKIP = {".git", ".quarto", BUILD, "__pycache__"}
LIBRARIES = f"{BUILD}/site_libs/"   # Quarto가 넣는 외부 라이브러리
APPROVED = "scripts/approved_images.txt"
DATA_FILES = {"data/outputs.yml", "data/profile.yml"}

FONTS = {".woff", ".woff2", ".ttf", ".otf"}
IMAGES = {".png", ".jpg", ".jpeg", ".gif", ".webp", ".avif", ".svg", ".ico", ".bmp", ".heic"}
DOCUMENTS = {
    ".pdf", ".hwp", ".hwpx", ".doc", ".docx", ".ppt", ".pptx", ".xls", ".xlsx", ".csv",
    ".zip", ".7z", ".gpkg", ".shp", ".dbf", ".tif", ".tiff", ".nc",
}
SETTINGS = {".qmd", ".md", ".yml", ".yaml", ".ipynb", ".json"}

# 모든 파일
SECRETS = (
    ("주민등록번호 형식", r"(?<!\d)\d{6}-[1-4]\d{6}(?!\d)"),
    ("비밀 키", r"BEGIN [A-Z ]*PRIVATE KEY"),
    ("비밀 키", r"\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_\w{20,}|AKIA[0-9A-Z]{16}|AIza[\w-]{30,}"
               r"|sk-[A-Za-z0-9_-]{20,}|xox[abprs]-[\w-]{10,})"),
    ("비밀 키", r"(?i)\b(?:password|passwd|secret|token|api_?key)[\"']?\s*[:=]\s*[\"'][^\"'\s]{12,}[\"']"),
)
# 외부 라이브러리를 뺀 모든 파일
MARKERS = (
    ("전화번호 형식", r"(?<![\d.])(?:\+82[-. ]?1|01)[016789][-. ]?\d{3,4}[-. ]?\d{4}(?!\d)"),
    ("전화번호 형식", r"(?<![\d.])(?:\+82[- ]?|0)(?:2|[3-6][1-5]|70)[-)] ?\d{3,4}-\d{4}(?!\d)"),
    ("공개 등급 표시", r"(?i)\bvisibility[\"']?\s*[:=]\s*[\"']?(?:private|review|public)\b"),
    ("공개 등급 표시", r"(?i)(?:등급|\blevel|\bstatus)[\"']?\s*[:=]\s*[\"']?(?:private|review|draft)\b"),
    ("공개 등급 표시", r"(?i)\[(?:private|review|draft)\]"),
    ("초안 표시", r"(?im)^[ \t\"'{,-]*drafts?[\"']?\s*:\s*(?!false\b|\[\])\S"),
    ("초안 표시", r"(?i)quarto:status[\"']\s+content=[\"']draft"),
    ("내부 필드", r"\b(?:file_path|internal_note|storage_path)[\"']?\s*:"),
    ("예시 문구", r"\[예시\]"),
    ("내부 파일 경로", r"(?<![A-Za-z0-9])[A-Za-z]:[\\/](?!/)"),
    ("내부 파일 경로", r"(?<![\w\\])\\\\[\w.-]{2,}\\"),
    ("내부 파일 경로", r"(?i)\bfile:/{2}"),
    ("내부 파일 경로", r"(?i)(?<![\w.])/(?:Users|home|mnt/[a-z])/"),
    ("내부 파일 경로", r"(?i)\barchive[\\/]+(?:projects|notes|catalog|scripts|backup)\b"),
    ("내부 파일 경로", r"(?i)\bdata[\\/]+materials\b"),
    ("내 컴퓨터 주소", r"(?i)https?:/{2}(?:localhost|127\.0\.0\.1)\b"),
)
# 글과 설정 파일
FIELDS = (
    ("공개 등급 표시", r"(?im)^[ \t\"'{,-]*visibility[\"']?\s*:"),
    ("공개 등급 표시", r"(?im)^[ \t]*-?[ \t]*[\w-]+[ \t]*:\s*[\"']?(?:private|review)[\"']?[ \t]*$"),
)


def compiled(rules):
    return [(name, re.compile(pattern)) for name, pattern in rules]


SECRETS, MARKERS, FIELDS = compiled(SECRETS), compiled(MARKERS), compiled(FIELDS)


def approved_images():
    path = ROOT / APPROVED
    lines = path.read_text(encoding="utf-8").splitlines() if path.is_file() else []
    return {line.strip() for line in lines if line.strip() and not line.startswith("#")}


def check_file(path, rel, images):
    if path.is_symlink():
        return [(rel, 0, "링크 파일")]
    suffix = path.suffix.lower()
    library = rel.startswith(LIBRARIES)
    problems = []
    if suffix in DOCUMENTS:
        return [(rel, 0, "원본 문서나 자료 파일")]
    if rel.startswith("data/") and rel not in DATA_FILES:
        problems.append((rel, 0, "data 폴더에 둘 수 없는 파일"))
    if suffix in IMAGES and not library and rel.removeprefix(f"{BUILD}/") not in images:
        problems.append((rel, 0, f"승인 목록({APPROVED})에 없는 그림"))
    if suffix in FONTS or (suffix in IMAGES and suffix != ".svg"):
        return problems
    try:
        text = path.read_text(encoding="utf-8-sig")
    except (OSError, UnicodeDecodeError):
        return [*problems, (rel, 0, "내용을 확인할 수 없는 파일")]

    rules = SECRETS if library else SECRETS + MARKERS
    if suffix in SETTINGS and not rel.startswith(f"{BUILD}/"):
        rules = rules + FIELDS
    found = {(text.count("\n", 0, m.start()) + 1, name) for name, pattern in rules for m in pattern.finditer(text)}
    return problems + [(rel, line, name) for line, name in sorted(found)]


def files_in(folder, skip=()):
    for path in sorted(folder.iterdir()):
        if path.name in skip:
            continue
        if path.is_dir() and not path.is_symlink():
            yield from files_in(path, {"__pycache__"})
        else:
            yield path


def main():
    for stream in (sys.stdout, sys.stderr):
        stream.reconfigure(encoding="utf-8")
    parser = argparse.ArgumentParser(description="공개 저장소 검사")
    parser.add_argument("--source", action="store_true", help="빌드 결과는 빼고 원본만 검사")
    args = parser.parse_args()

    paths = list(files_in(ROOT, SKIP))
    if not args.source:
        if not (ROOT / BUILD / "index.html").is_file():
            print("[실패] 빌드 결과가 없습니다. 먼저 quarto render를 실행하세요.", file=sys.stderr)
            return 1
        paths += files_in(ROOT / BUILD)
    images = approved_images()
    problems = [p for path in paths for p in check_file(path, path.relative_to(ROOT).as_posix(), images)]
    target = "원본" if args.source else "원본과 빌드 결과"
    if problems:
        print(f"[실패] {target}에서 문제 {len(problems)}건", file=sys.stderr)
        for rel, line, name in problems:
            print(f"  - {rel}{f':{line}' if line else ''}: {name}", file=sys.stderr)
        return 1
    print(f"[통과] 공개 저장소 검사: {target} {len(paths)}개 파일")
    return 0


if __name__ == "__main__":
    sys.exit(main())
