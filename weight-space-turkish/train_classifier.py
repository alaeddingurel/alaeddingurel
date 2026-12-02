"""Classify Turkish letters *from the weights* of their SIREN INRs.

Models (pick with --model):

  mlp        Flatten all 1,185 INR parameters into one vector and use a plain MLP.
             This ignores weight-space symmetries, so it is the naive baseline.

  mlp_aug    The same MLP, trained with function-preserving augmentations:
             random permutations of the hidden neurons and, because sin is odd,
             random sign flips of whole neurons. The INR still draws the same
             letter, but the weight vector is different.

  deepsets   A "nested DeepSets" network that is exactly invariant to permuting
             the neurons in hidden layer 1 and in hidden layer 2:
               pair (j, i) -> phi([W2_ji, W1_i, b1_i])   pooled over i
               neuron j    -> psi([pooled_j, b2_j, W3_j]) pooled over j
               network     -> rho([pooled, b3]) -> logits
             It is a minimal stand-in for DWSNets / NFN equivariant layers.

  pixels     Reference only: a small CNN on the original 28x28 images, which
             shows how much a weight-space model leaves on the table.

Besides overall accuracy, the script reports accuracy on the six Turkish
diacritic pairs (C/Ç, G/Ğ, I/İ, O/Ö, S/Ş, U/Ü), which is where weight-space
models struggle most: the signal is a dot or a hook of only a few pixels.

Usage:
    python train_classifier.py --model deepsets
    python train_classifier.py --model mlp_aug --split font    # test on unseen fonts
"""
from __future__ import annotations

import argparse
import time

import torch
import torch.nn as nn
import torch.nn.functional as F

KEYS = ["W1", "b1", "W2", "b2", "W3", "b3"]
DIACRITIC_PAIRS = [("C", "Ç"), ("G", "Ğ"), ("I", "İ"), ("O", "Ö"), ("S", "Ş"), ("U", "Ü")]


# --------------------------------------------------------------------------- data
def split_indices(labels, font_ids, mode: str, seed: int):
    g = torch.Generator().manual_seed(seed)
    n = len(labels)
    if mode == "font":
        # hold out whole fonts: test = unseen typefaces
        fonts = font_ids.unique()
        fonts = fonts[torch.randperm(len(fonts), generator=g)]
        n_test = max(1, round(0.15 * len(fonts)))
        test_f, val_f = fonts[:n_test], fonts[n_test:2 * n_test]
        test = torch.isin(font_ids, test_f)
        val = torch.isin(font_ids, val_f)
        train = ~(test | val)
        return train.nonzero().squeeze(1), val.nonzero().squeeze(1), test.nonzero().squeeze(1)
    # stratified random split 70 / 15 / 15
    tr, va, te = [], [], []
    for c in labels.unique():
        idx = (labels == c).nonzero().squeeze(1)
        idx = idx[torch.randperm(len(idx), generator=g)]
        a, b = int(0.7 * len(idx)), int(0.85 * len(idx))
        tr.append(idx[:a]); va.append(idx[a:b]); te.append(idx[b:])
    return torch.cat(tr), torch.cat(va), torch.cat(te)


class WeightNormalizer:
    """Per-tensor standardisation; statistics come from the training INRs only."""

    def __init__(self, weights: dict, train_idx):
        self.stats = {k: (weights[k][train_idx].mean(), weights[k][train_idx].std()) for k in KEYS}

    def __call__(self, w: dict) -> dict:
        return {k: (w[k] - self.stats[k][0]) / self.stats[k][1] for k in KEYS}


def augment(w: dict) -> dict:
    """Function-preserving transformations of a batch of SIRENs 2->h->h->1.

    * permute hidden-1 neurons: rows of W1, b1 and columns of W2
    * permute hidden-2 neurons: rows of W2, b2 and columns of W3
    * flip the sign of a hidden neuron (incoming weights, bias and outgoing
      weights), valid because sin(-x) = -sin(x)

    Applied to *raw* (un-normalised) weights so that sign flips are exact.
    """
    B, h = w["b1"].shape
    dev = w["b1"].device
    p1 = torch.argsort(torch.rand(B, h, device=dev), dim=1)
    p2 = torch.argsort(torch.rand(B, h, device=dev), dim=1)
    s1 = torch.randint(0, 2, (B, h), device=dev) * 2.0 - 1
    s2 = torch.randint(0, 2, (B, h), device=dev) * 2.0 - 1

    gather_rows = lambda x, p: torch.gather(x, 1, p.view(B, h, *[1] * (x.dim() - 2)).expand_as(x))
    W1 = gather_rows(w["W1"], p1) * gather_rows(s1, p1)[..., None]
    b1 = gather_rows(w["b1"], p1) * gather_rows(s1, p1)
    W2 = w["W2"] * s1[:, None, :]                                    # sign of hidden-1 inputs
    W2 = torch.gather(W2, 2, p1[:, None, :].expand_as(W2))           # permute columns
    W2 = gather_rows(W2, p2) * gather_rows(s2, p2)[..., None]        # permute + sign rows
    b2 = gather_rows(w["b2"], p2) * gather_rows(s2, p2)
    W3 = w["W3"] * s2[:, None, :]
    W3 = torch.gather(W3, 2, p2[:, None, :].expand_as(W3))
    return {"W1": W1, "b1": b1, "W2": W2, "b2": b2, "W3": W3, "b3": w["b3"]}


# --------------------------------------------------------------------------- models
class WeightMLP(nn.Module):
    def __init__(self, n_params: int, n_classes: int, width: int = 512, dropout: float = 0.2):
        super().__init__()
        self.net = nn.Sequential(
            nn.Linear(n_params, width), nn.LayerNorm(width), nn.GELU(), nn.Dropout(dropout),
            nn.Linear(width, width), nn.LayerNorm(width), nn.GELU(), nn.Dropout(dropout),
            nn.Linear(width, n_classes),
        )

    def forward(self, w: dict) -> torch.Tensor:
        return self.net(torch.cat([w[k].flatten(1) for k in KEYS], dim=1))


def mlp(d_in, d, d_out, n_layers=2):
    layers, dims = [], [d_in] + [d] * (n_layers - 1) + [d_out]
    for i in range(len(dims) - 1):
        layers.append(nn.Linear(dims[i], dims[i + 1]))
        if i < len(dims) - 2:
            layers.append(nn.GELU())
    return nn.Sequential(*layers)


class NestedDeepSets(nn.Module):
    """Invariant to independent permutations of both hidden layers."""

    def __init__(self, n_classes: int, d: int = 64, dropout: float = 0.1):
        super().__init__()
        self.embed_i = mlp(3, d, d)               # hidden-1 neuron: (W1_i[2], b1_i)
        self.ctx_i = mlp(2 * d, d, d)             # one equivariant mixing step among hidden-1 neurons
        self.phi = mlp(d + 1, d, d)   # pair (j, i): W2_ji + neuron-i embedding
        self.psi = mlp(2 * d + 2, d, d, n_layers=3)   # hidden-2 neuron: pooled pairs + (b2_j, W3_j)
        self.rho = nn.Sequential(nn.Linear(2 * d + 1, d), nn.GELU(), nn.Dropout(dropout), nn.Linear(d, n_classes))

    def forward(self, w: dict) -> torch.Tensor:
        u = self.embed_i(torch.cat([w["W1"], w["b1"][..., None]], -1))            # [B, h1, d]
        u = u + self.ctx_i(torch.cat([u, u.mean(1, keepdim=True).expand_as(u)], -1))
        B, h2, h1 = w["W2"].shape
        pair = torch.cat([u[:, None].expand(B, h2, h1, -1), w["W2"][..., None]], -1)  # [B, h2, h1, d+1]
        e = self.phi(pair)
        z = torch.cat([e.mean(2), e.amax(2)], -1)                                   # pool over i
        v = self.psi(torch.cat([z, w["b2"][..., None], w["W3"].transpose(1, 2)], -1))  # [B, h2, d]
        g = torch.cat([v.mean(1), v.amax(1), w["b3"]], -1)                          # pool over j
        return self.rho(g)


class PixelCNN(nn.Module):
    def __init__(self, n_classes: int):
        super().__init__()
        self.net = nn.Sequential(
            nn.Conv2d(1, 32, 3, padding=1), nn.GELU(), nn.Conv2d(32, 32, 3, padding=1), nn.GELU(), nn.MaxPool2d(2),
            nn.Conv2d(32, 64, 3, padding=1), nn.GELU(), nn.MaxPool2d(2), nn.Flatten(),
            nn.Dropout(0.3), nn.Linear(64 * 7 * 7, 256), nn.GELU(), nn.Linear(256, n_classes),
        )

    def forward(self, x):
        return self.net(x[:, None])


# --------------------------------------------------------------------------- train / eval
def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--model", choices=["mlp", "mlp_aug", "deepsets", "pixels"], default="deepsets")
    ap.add_argument("--inrs", default="data/turkish_inrs.pt")
    ap.add_argument("--images", default="data/turkish_letters.pt", help="only used by --model pixels")
    ap.add_argument("--split", choices=["random", "font"], default="random")
    ap.add_argument("--epochs", type=int, default=150)
    ap.add_argument("--batch", type=int, default=128)
    ap.add_argument("--lr", type=float, default=1e-3)
    ap.add_argument("--wd", type=float, default=1e-2)
    ap.add_argument("--seed", type=int, default=0)
    args = ap.parse_args()

    torch.manual_seed(args.seed)
    torch.set_num_threads(max(1, torch.get_num_threads()))
    device = "cuda" if torch.cuda.is_available() else "cpu"

    data = torch.load(args.inrs)
    labels, classes = data["labels"], data["classes"]
    tr, va, te = split_indices(labels, data["font_ids"], args.split, args.seed)
    print(f"model={args.model} split={args.split}  train/val/test = {len(tr)}/{len(va)}/{len(te)}  "
          f"(INR mean PSNR {data['psnr'].mean():.1f} dB)")

    if args.model == "pixels":
        X = torch.load(args.images)["images"].to(device)
        get = lambda idx, train: X[idx]
        model = PixelCNN(len(classes))
    else:
        W = {k: v.to(device) for k, v in data["weights"].items()}
        norm = WeightNormalizer(W, tr.to(device))
        use_aug = args.model in ("mlp_aug", "deepsets")

        def get(idx, train):
            w = {k: v[idx] for k, v in W.items()}
            if train and use_aug:
                w = augment(w)
            return norm(w)

        if args.model == "deepsets":
            model = NestedDeepSets(len(classes))
        else:
            model = WeightMLP(sum(W[k][0].numel() for k in KEYS), len(classes))

    model = model.to(device)
    print(f"parameters: {sum(p.numel() for p in model.parameters()):,}")
    opt = torch.optim.AdamW(model.parameters(), lr=args.lr, weight_decay=args.wd)
    steps_per_epoch = (len(tr) + args.batch - 1) // args.batch
    sched = torch.optim.lr_scheduler.OneCycleLR(opt, args.lr, total_steps=args.epochs * steps_per_epoch)
    y = labels.to(device)

    @torch.no_grad()
    def predict(idx):
        model.eval()
        return torch.cat([model(get(idx[i:i + 512].to(device), False)).argmax(1) for i in range(0, len(idx), 512)])

    best_val, best_state, t0 = -1.0, None, time.time()
    for epoch in range(1, args.epochs + 1):
        model.train()
        perm = tr[torch.randperm(len(tr))].to(device)
        total = 0.0
        for i in range(0, len(perm), args.batch):
            idx = perm[i:i + args.batch]
            loss = F.cross_entropy(model(get(idx, True)), y[idx], label_smoothing=0.1)
            opt.zero_grad(set_to_none=True)
            loss.backward()
            opt.step()
            sched.step()
            total += loss.item() * len(idx)
        if epoch % 10 == 0 or epoch == args.epochs:
            val_acc = (predict(va) == y[va.to(device)]).float().mean().item()
            if val_acc > best_val:
                best_val = val_acc
                best_state = {k: v.detach().clone() for k, v in model.state_dict().items()}
            print(f"  epoch {epoch:4d}  loss {total / len(tr):.3f}  val acc {val_acc:.3f}  ({time.time() - t0:.0f}s)")

    model.load_state_dict(best_state)
    pred = predict(te).cpu()
    true = labels[te]
    acc = (pred == true).float().mean().item()
    print(f"\nTEST accuracy ({args.model}): {acc:.3f}   [best val {best_val:.3f}]")

    # --- Turkish diacritic pairs: accuracy on those 12 classes and confusions inside each pair
    print("\nDiacritic pairs (accuracy on each letter, and how often it is mistaken for its partner):")
    cidx = {c: i for i, c in enumerate(classes)}
    for a, b in DIACRITIC_PAIRS:
        parts = []
        for x, other in ((a, b), (b, a)):
            m = true == cidx[x]
            ax = (pred[m] == cidx[x]).float().mean().item()
            conf = (pred[m] == cidx[other]).float().mean().item()
            parts.append(f"{x}: {ax:.2f} (→{other} {conf:.2f})")
        print(f"   {a}/{b}   " + "   ".join(parts))

    # --- most common confusions overall
    cm = torch.zeros(len(classes), len(classes), dtype=torch.long)
    cm.index_put_((true, pred), torch.ones_like(true), accumulate=True)
    cm.fill_diagonal_(0)
    top = torch.topk(cm.flatten(), 8)
    print("\nMost frequent confusions (true → predicted, count):")
    for v, flat in zip(top.values.tolist(), top.indices.tolist()):
        if v == 0:
            break
        print(f"   {classes[flat // len(classes)]} → {classes[flat % len(classes)]}: {v}")


if __name__ == "__main__":
    main()
