# BizFlow AI — Brand Asset Pack

Official brand identity assets for **BizFlow AI** (**Concept 2: Intelligent Business Workflow + Diamond-Spark**).

> **Note:** These assets are provided in a standalone `brand-assets/` folder for review and future marketing/product rollout. The frozen production application (`commit 4d84268`) has not been modified.

---

## Brand Identity Summary

- **Official Wordmark:** `BizFlow AI` (always written with a single space between `BizFlow` and `AI`, PascalCase `BizFlow` + uppercase `AI`)
- **Typography:** `Plus Jakarta Sans` (Fallback stack: `Inter`, `Segoe UI`, `system-ui`, `sans-serif`), Weight `700` (Bold), tracking `-0.025em`
- **Primary Symbol:** Ascending diagonal workflow rail (`#181C32` → `#5445B5` → `#8272EF`) crossed by a secondary data flow path and anchored by the central 4-point **Diamond-Spark** intelligence core

### Official Colour Palette

| Token | Name | HEX | Usage |
| :--- | :--- | :--- | :--- |
| Primary Brand | **Flow Indigo** | `#5445B5` | Primary brand mark, dark gradient anchor, `AI` wordmark accent on light surfaces |
| Secondary Accent | **Electric Violet** | `#8272EF` | Output node, luminous gradient highlight, `AI` wordmark accent on dark surfaces |
| Light Surface Text | **Deep Navy** | `#181C32` | `BizFlow` wordmark on light surfaces, dark UI backgrounds |
| Dark Surface Alt | **Elevated Navy** | `#232846` | Dark card / sidebar surface pairing |
| Highlight Tint | **Light Iris** | `#C3B8FF` | Subtle accent on dark backgrounds and gradient spark tips |
| Subtle Surface | **Cloud Mist** | `#F7F8FC` | Recommended light page background |
| Pure White | **Pure White** | `#FFFFFF` | `BizFlow` wordmark on dark surfaces, crisp icon knockouts |
| Hairline Border | **Cool Silver** | `#E6E8F2` | Light icon border & container stroke |

---

## Directory & File Reference

```text
brand-assets/
├── README.md
├── logos/
│   ├── bizflow-ai-logo-light.svg          (320×80 vector lockup for light backgrounds)
│   ├── bizflow-ai-logo-light.png          (640×160 @2x transparent PNG for light backgrounds)
│   ├── bizflow-ai-logo-dark.svg           (320×80 vector lockup for dark backgrounds)
│   ├── bizflow-ai-logo-dark.png           (640×160 @2x transparent PNG for dark backgrounds)
│   ├── bizflow-ai-wordmark-light.svg      (240×64 vector wordmark for light backgrounds)
│   ├── bizflow-ai-wordmark-light.png      (480×128 @2x transparent PNG for light backgrounds)
│   ├── bizflow-ai-wordmark-dark.svg       (240×64 vector wordmark for dark backgrounds)
│   └── bizflow-ai-wordmark-dark.png       (480×128 @2x transparent PNG for dark backgrounds)
├── symbols/
│   ├── bizflow-ai-symbol-light.svg        (512×512 standalone icon mark for light backgrounds)
│   ├── bizflow-ai-symbol-light.png        (512×512 transparent PNG icon mark for light backgrounds)
│   ├── bizflow-ai-symbol-dark.svg         (512×512 standalone icon mark for dark backgrounds)
│   └── bizflow-ai-symbol-dark.png         (512×512 transparent PNG icon mark for dark backgrounds)
├── favicons/
│   ├── favicon.svg                        (64×64 vector favicon simplified for 16px clarity)
│   ├── favicon-16x16.png                  (16×16 transparent PNG browser tab icon)
│   ├── favicon-32x32.png                  (32×32 transparent PNG standard/Retina favicon)
│   └── favicon-48x48.png                  (48×48 transparent PNG shortcut/desktop icon)
└── app-icons/
    ├── app-icon-primary.svg               (512×512 Deep Navy → Flow Indigo → Electric Violet squircle)
    ├── app-icon-192x192.png               (192×192 transparent-corner PNG for Android/PWA manifest)
    ├── app-icon-512x512.png               (512×512 transparent-corner PNG for store/splash PWA)
    ├── app-icon-light.svg                 (512×512 white squircle with #E6E8F2 border)
    └── app-icon-light-512x512.png         (512×512 transparent-corner light app icon PNG)
```

---

## File-by-File Usage Guide

### 1. Primary Logos (`logos/`)
- **`bizflow-ai-logo-light.svg` / `bizflow-ai-logo-light.png`**: Full horizontal lockup (Diamond-Spark workflow symbol + `"BizFlow AI"` wordmark) for white or `#F7F8FC` headers, light marketing pages, PDFs, invoices, and email signatures.
- **`bizflow-ai-logo-dark.svg` / `bizflow-ai-logo-dark.png`**: Full horizontal lockup with white `"BizFlow"` and `#8272EF` `"AI"` for `#181C32` / `#232846` navigation sidebars, dark hero banners, and dark-mode docs.
- **`bizflow-ai-wordmark-light.*` & `bizflow-ai-wordmark-dark.*`**: Text-only `"BizFlow AI"` lockups for compact navigation bars or co-branded layouts where the standalone symbol already appears elsewhere.

### 2. Standalone Symbols (`symbols/`)
- **`bizflow-ai-symbol-light.svg` / `bizflow-ai-symbol-light.png`**: Unboxed Diamond-Spark + 4-node workflow symbol calibrated for light surfaces (uses Deep Navy `#181C32` origin node and Flow Indigo `#5445B5` core).
- **`bizflow-ai-symbol-dark.svg` / `bizflow-ai-symbol-dark.png`**: Inverted brightness calibration for dark surfaces (`#FFFFFF` origin node and `#C3B8FF` → `#8272EF` core so the center remains sharp against `#181C32`).

### 3. Favicons (`favicons/`)
- **`favicon.svg`**, **`favicon-16x16.png`**, **`favicon-32x32.png`**, **`favicon-48x48.png`**: Specially simplified for small viewports (`16px`–`48px`) by using a clean 2-node ascending rail and an enlarged white Diamond-Spark on a rounded `#5445B5` → `#8272EF` container so it stays unmistakable in crowded browser tabs.

### 4. Mobile & PWA App Icons (`app-icons/`)
- **`app-icon-primary.svg`**, **`app-icon-192x192.png`**, **`app-icon-512x512.png`**: Primary app launcher / PWA icon featuring the Deep Navy → Flow Indigo → Electric Violet rounded squircle (`rx="112"` on `512×512`) with crisp white mark geometry.
- **`app-icon-light.svg`**, **`app-icon-light-512x512.png`**: Alternate light-mode app tile (`#FFFFFF` squircle with subtle `#E6E8F2` border) for light-themed integrations, marketplaces, or partner directories.

---

## Usage Rules

1. **Maintain the space:** Always render the brand name as **`BizFlow AI`** — never `BizFlowAI`, `bizflow ai`, or `BIZFLOW AI`.
2. **Preserve clear space:** Keep a minimum margin equal to half the symbol height around any logo lockup.
3. **Match light vs. dark assets to surface contrast:** Use `*-light` variants on light backgrounds (`#FFFFFF`, `#F7F8FC`) and `*-dark` variants on dark navy backgrounds (`#181C32`, `#232846`).
4. **Minimum sizes:** Do not scale full horizontal logos below `120px` wide; switch to `symbols/` or `favicons/` below that threshold.
