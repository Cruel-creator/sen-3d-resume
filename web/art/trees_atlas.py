"""Raw Blender render -> 512 px leaf atlas. Usage: python art/trees_atlas.py raw.png public/monaco/tex/tree_leaves_512.webp"""
import sys
from PIL import Image, ImageFilter
import numpy as np
raw = Image.open(sys.argv[1]).convert('RGBA')
a = np.asarray(raw).astype(np.float32)
alpha = a[..., 3:4] / 255
lum = a[..., :3].mean(-1, keepdims=True)
mean = (lum * alpha).sum() / alpha.sum()
lum = np.clip(178 + (lum * (178 / mean) - 178) * .7, 70, 250)                                 # tint comes from the vertex colours
# colour under the cut-out, so small mips do not fade the edges to black
fill = np.asarray(Image.fromarray(np.uint8(np.clip(lum * alpha, 0, 255))[..., 0]).filter(ImageFilter.GaussianBlur(12))).astype(np.float32)[..., None]
cov = np.asarray(Image.fromarray(np.uint8(alpha * 255)[..., 0]).filter(ImageFilter.GaussianBlur(12))).astype(np.float32)[..., None] / 255
under = np.where(cov > .05, fill / np.maximum(cov, .05), 178)
rgb = lum * alpha + under * (1 - alpha)
h, w = rgb.shape[:2]
rng = np.random.default_rng(5)
grain = Image.fromarray(np.uint8(rng.uniform(120, 235, (64, 24)))).resize((w // 2, h // 2), Image.BICUBIC)
rgb[: h // 2, w // 2:] = np.asarray(grain)[..., None]    # solid quadrant: top right
alpha = alpha.copy(); alpha[: h // 2, w // 2:] = 1
img = np.concatenate([np.repeat(np.clip(rgb, 0, 255), 3, -1), alpha * 255], -1).astype(np.uint8)
Image.fromarray(img, 'RGBA').resize((512, 512), Image.LANCZOS).save(sys.argv[2], quality=80, alpha_quality=80, method=6, exact=True)
