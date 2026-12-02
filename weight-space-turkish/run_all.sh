#!/usr/bin/env bash
# Full pipeline: render dataset -> fit INRs (two init regimes) -> train all classifiers.
# Around 1 hour on a 4-core laptop CPU, a few minutes on a GPU.
set -euo pipefail
cd "$(dirname "$0")"

python make_dataset.py --per-class 150 --out data/turkish_letters.pt

python fit_inrs.py --init random --out data/turkish_inrs.pt
python fit_inrs.py --init shared --out data/turkish_inrs_shared.pt

python train_classifier.py --model pixels
for inrs in data/turkish_inrs.pt data/turkish_inrs_shared.pt; do
  for model in mlp mlp_aug deepsets; do
    python train_classifier.py --model "$model" --inrs "$inrs"
  done
done
