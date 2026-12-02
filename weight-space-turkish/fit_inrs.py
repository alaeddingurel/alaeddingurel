"""Fit one SIREN implicit neural representation (INR) per Turkish-letter image.

Each INR is a tiny MLP  f_theta(x, y) -> intensity  with architecture
2 -> 32 -> 32 -> 1 and sine activations (Sitzmann et al., 2020), i.e. the same
setup as the MNIST-INR benchmark from DWSNets / NFN. The weights theta of these
networks are the *dataset* for the weight-space classifier in train_classifier.py.

Thousands of INRs are fitted in parallel with batched matmuls, so this runs in
a few minutes on a laptop CPU (much faster on a GPU).

Usage:
    python fit_inrs.py --data data/turkish_letters.pt --out data/turkish_inrs.pt
"""
from __future__ import annotations

import argparse
import math
import time

import torch

W0 = 30.0  # SIREN frequency


def make_grid(h: int = 28, w: int = 28) -> torch.Tensor:
    ys, xs = torch.meshgrid(torch.linspace(-1, 1, h), torch.linspace(-1, 1, w), indexing="ij")
    return torch.stack([xs, ys], dim=-1).reshape(-1, 2)  # [P, 2]


def siren_init(n: int, hidden: int, generator: torch.Generator, shared: bool = False) -> dict[str, torch.Tensor]:
    """Standard SIREN init. With shared=True all n networks start from the *same*
    draw (one fixed theta_0), otherwise each network gets its own random init."""
    if shared:
        return {k: v.expand(n, *v.shape[1:]).clone() for k, v in siren_init(1, hidden, generator).items()}

    def u(shape, bound):
        return (torch.rand(shape, generator=generator) * 2 - 1) * bound

    return {
        "W1": u((n, hidden, 2), 1 / 2),
        "b1": u((n, hidden), 1 / math.sqrt(2)),
        "W2": u((n, hidden, hidden), math.sqrt(6 / hidden) / W0),
        "b2": u((n, hidden), 1 / math.sqrt(hidden)),
        "W3": u((n, 1, hidden), math.sqrt(6 / hidden) / W0),
        "b3": u((n, 1), 1 / math.sqrt(hidden)),
    }


def siren_forward(p: dict[str, torch.Tensor], coords: torch.Tensor) -> torch.Tensor:
    """Batched forward pass. coords [P, 2] -> output [n, P]."""
    h = torch.sin(W0 * (torch.einsum("pd,nhd->nph", coords, p["W1"]) + p["b1"][:, None]))
    h = torch.sin(W0 * (torch.einsum("nph,nkh->npk", h, p["W2"]) + p["b2"][:, None]))
    out = torch.einsum("nph,noh->npo", h, p["W3"]) + p["b3"][:, None]
    return out.squeeze(-1)


def fit_batch(images: torch.Tensor, steps: int, lr: float, hidden: int, generator, device,
              shared_init: bool = False) -> tuple:
    n = images.shape[0]
    coords = make_grid(*images.shape[1:]).to(device)
    target = (images.reshape(n, -1).to(device) - 0.5) * 2  # map pixels to [-1, 1]
    params = {k: v.to(device).requires_grad_() for k, v in siren_init(n, hidden, generator, shared_init).items()}
    opt = torch.optim.Adam(params.values(), lr=lr)
    for _ in range(steps):
        opt.zero_grad(set_to_none=True)
        # mean over pixels, *sum* over networks -> each INR gets its own unscaled gradient
        loss = ((siren_forward(params, coords) - target) ** 2).mean(1).sum()
        loss.backward()
        opt.step()
    with torch.no_grad():
        mse = ((siren_forward(params, coords) - target) ** 2).mean(1) / 4  # MSE in [0,1] pixel units
        psnr = -10 * torch.log10(mse)
    return {k: v.detach().cpu() for k, v in params.items()}, psnr.cpu()


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--data", default="data/turkish_letters.pt")
    ap.add_argument("--out", default="data/turkish_inrs.pt")
    ap.add_argument("--hidden", type=int, default=32)
    ap.add_argument("--steps", type=int, default=300)
    ap.add_argument("--lr", type=float, default=2e-3)
    ap.add_argument("--batch", type=int, default=256, help="INRs fitted in parallel")
    ap.add_argument("--init", choices=["random", "shared"], default="random",
                    help="random: independent init per INR (standard benchmark setting); "
                         "shared: every INR starts from the same theta_0")
    ap.add_argument("--seed", type=int, default=0)
    args = ap.parse_args()

    device = "cuda" if torch.cuda.is_available() else "cpu"
    data = torch.load(args.data)
    images = data["images"]
    gen = torch.Generator().manual_seed(args.seed)
    if args.init == "shared":
        gen_state = gen.get_state()

    chunks, psnrs = [], []
    t0 = time.time()
    for start in range(0, len(images), args.batch):
        if args.init == "shared":
            gen.set_state(gen_state)  # identical theta_0 for every chunk
        p, psnr = fit_batch(images[start:start + args.batch], args.steps, args.lr, args.hidden, gen, device,
                            shared_init=args.init == "shared")
        chunks.append(p)
        psnrs.append(psnr)
        print(f"  fitted {min(start + args.batch, len(images))}/{len(images)} INRs "
              f"(mean PSNR {psnr.mean():.1f} dB, {time.time() - t0:.0f}s)", flush=True)

    weights = {k: torch.cat([c[k] for c in chunks]) for k in chunks[0]}
    psnr = torch.cat(psnrs)
    print(f"Done. PSNR mean {psnr.mean():.2f} dB, min {psnr.min():.2f} dB")
    torch.save({
        "weights": weights,           # dict of [N, ...] tensors, one INR per row
        "psnr": psnr,
        "labels": data["labels"],
        "font_ids": data["font_ids"],
        "fonts": data["fonts"],
        "classes": data["classes"],
        "hidden": args.hidden,
        "init": args.init,
    }, args.out)
    print(f"Saved INR weights to {args.out}")


if __name__ == "__main__":
    main()
