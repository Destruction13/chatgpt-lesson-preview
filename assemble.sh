#!/usr/bin/env bash
set -euo pipefail
cat parts/lesson.000 parts/lesson.001 parts/lesson.002 parts/lesson.003 > public/lesson-circle.mp4
sha256sum --strict -c preview.sha256
