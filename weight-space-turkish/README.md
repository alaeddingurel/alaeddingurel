# Weight-space learning on a Turkish dataset

Most weight-space learning tutorials and benchmarks (DWSNets, NFN, NFT, ...)
use the same example: fit one small neural network (an INR) to each **MNIST**
digit or CIFAR image, then train a model that takes those networks' **weights**
as input and predicts the class.

This folder runs that pipeline on a Turkish dataset: the **29 letters of the
Turkish alphabet**.

```
A B C Ç D E F G Ğ H I İ J K L M N O Ö P R S Ş T U Ü V Y Z
```

The Turkish alphabet makes this harder than MNIST. Six classes differ from
another class only by a diacritic of a few pixels:
**C/Ç, G/Ğ, I/İ, O/Ö, S/Ş, U/Ü**. The weight-space model has to find that
detail among more than a thousand weights, so the dataset shows directly how
much fine spatial detail survives the trip into weight space.

![Turkish letters dataset](assets/preview.png)

## Pipeline

| Step | Script | What it does |
|---|---|---|
| 1 | `make_dataset.py` | Renders a 28×28 MNIST-style image set for the 29 letters. It uses every font on the machine with full Turkish coverage and adds rotation, shear, stroke-width, shift and blur jitter. Fonts without Turkish glyphs are detected and skipped. |
| 2 | `fit_inrs.py` | Fits a SIREN `2 → 32 → 32 → 1` (1,185 parameters) to each image, with thousands fitted in parallel via batched `einsum`. `--init random` gives every INR its own init (the standard benchmark setting). `--init shared` starts every INR from the same θ₀. |
| 3 | `train_classifier.py` | Classifies the letter **from the INR weights only**. Models: `mlp`, `mlp_aug`, `deepsets`, and `pixels` (a CNN on the images, as a reference). Reports overall accuracy, per-diacritic-pair accuracy and the most frequent confusions. |

### Weight-space models

* **`mlp`**: flattens the 1,185 weights and passes them to an MLP. This is the naive baseline.
* **`mlp_aug`**: the same MLP, trained with *function-preserving* augmentations.
  These randomly permute the neurons of each hidden layer and randomly flip the
  sign of whole neurons. The sign flips are valid because `sin(-x) = -sin(x)`.
  The augmented INR draws exactly the same letter; this is checked numerically,
  with a max output difference of about 4e-7.
* **`deepsets`**: a *nested DeepSets* network that is **exactly invariant** to
  permuting the neurons of hidden layer 1 and, independently, of hidden layer 2:

  ```
  pair (j,i):  phi([W2[j,i], embed(W1[i], b1[i])])  → mean/max over i
  neuron j:    psi([pooled_j, b2[j], W3[j]])         → mean/max over j
  network:     rho([pooled, b3])                     → 29 logits
  ```

  It is a small, readable stand-in for DWSNets/NFN equivariant layers. The
  measured invariance error is about 1e-8. It is trained with the same
  augmentations as `mlp_aug`: the permutations are a no-op for it, and the
  sign flips teach the one symmetry it does not build in.

## Results

These numbers come from one run on a 4-core CPU, with 150 images per letter
(4,350 INRs, 3,045 / 638 / 667 train/val/test) and seed 0. The INRs reach a
mean PSNR of about 53 dB, so the weights do encode the images.

| Model | INR init | Test acc. |
|---|---|---|
| `pixels` (CNN on the 28×28 images, upper bound) | – | **99.7%** |
| `mlp` | random | 4.2% (chance level is 3.4%) |
| `mlp_aug` | random | 3.3% |
| `deepsets` | random | **15.0%** |
| `mlp` | shared | **86.8%** |
| `mlp_aug` | shared | 7.8% |
| `deepsets` | shared | 40.0% |
| `mlp`, **held-out fonts** (`--split font`) | shared | 78.2% |

What the results show:

1. **Symmetries matter when every INR has its own init.** Neurons in different
   INRs are not aligned, so a flat MLP sees noise and stays at chance level. The
   permutation-invariant model is the only one that learns, though 3k training
   INRs is very little data for it. The DWSNets MNIST-INR benchmark uses about
   60k INRs per split.
2. **A shared init aligns the networks for free.** INRs fitted from the same θ₀
   stay in the same basin, so weight *i* means roughly the same thing in every
   network. The plain MLP then reaches 87%.
3. **Augmentation and invariance throw that alignment away.** With a shared
   init, permuting neurons gives inputs the model never sees at test time
   (`mlp_aug` drops to 7.8%). The invariant model also cannot use the alignment,
   so it lands at 40%.
4. **The Turkish-specific difficulty is visible.** I ↔ İ, the dot over a single
   stroke, is the most frequent confusion for the best model: I→İ 26%, İ→I 17%.
   Hooks and breves (Ç, Ş, Ğ) are recovered much more reliably. The `pixels`
   CNN gets almost everything right, so the information is in the images. What
   is lost happens on the way into weight space.

## Run it

```bash
pip install -r requirements.txt
./run_all.sh            # everything, about 1 h on a laptop CPU (minutes on a GPU)

# or step by step
python make_dataset.py --per-class 150
python fit_inrs.py --init shared --out data/turkish_inrs_shared.pt
python train_classifier.py --model mlp --inrs data/turkish_inrs_shared.pt
python train_classifier.py --model deepsets --inrs data/turkish_inrs.pt
python train_classifier.py --model mlp --inrs data/turkish_inrs_shared.pt --split font   # unseen fonts
```

On macOS or Windows the script searches the system font folders automatically.
You can also point it at your own fonts with `--font-dir`.

## Ideas to extend it

* **More data:** `--per-class 1000` or more brings this closer to the MNIST-INR
  benchmark size.
* **Lowercase letters**, especially **ı / i**, the most famous Turkish letter pair.
* **Sign-invariant layers** (SIREN neurons are also symmetric under sign flips),
  or plug in real DWSNet / NFN / graph-network layers.
* **Other weight-space tasks** on the same INRs: editing (add or remove a
  diacritic directly in weight space) or predicting the font family.
