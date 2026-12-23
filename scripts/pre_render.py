"""빌드 전 검사. Quarto가 자동으로 실행하며, 실패하면 빌드가 중단된다.

내 컴퓨터에서는 비공개 목록과 대조하는 검사를 먼저 하고, 이어서 공개 저장소 검사를 한다.
온라인에는 비공개 목록이 없으므로 공개 저장소 검사만 한다.
"""

import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
PRIVATE = HERE.parents[1] / "archive"


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    commands = [[HERE / "check_public.py", "--source"]]
    if PRIVATE.exists():
        # 폴더는 있는데 검사 파일이 없으면 여기서 실패한다. 건너뛰지 않는다
        commands.insert(0, [PRIVATE / "scripts" / "check_site.py"])
    else:
        print("[안내] 온라인 환경: 공개 저장소 검사만 실행합니다.", flush=True)
    for command in commands:
        if subprocess.run([sys.executable, *map(str, command)]).returncode:
            return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
