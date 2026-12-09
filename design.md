---
version: 3.0
name: Rclone-Sync Studio Gloss (Z-Station Studio)
source: https://github.com/dincenzo2-wq/Rclone-Sync (rclone-ui/src/components/look)
description: Tactile dark obsidian canvas with ambient radial Sky/Blue tone-wash, rounded-2xl floating panels with translucent hairline borders, glossy gradient IconTile squircles, and lit-from-above gradient primary buttons.
colors:
  background: "#121212"
  sidebar: "#CC161616"
  surface-panel: "#18181B"
  surface-hover: "#202024"
  border-hairline: "#14FFFFFF"
  border-hover: "#29FFFFFF"
  gloss-top-highlight: "#4DFFFFFF"
  primary-text: "#FAFAFA"
  secondary-text: "#A1A1AA"
  muted-text: "#71717A"
  tone-wash: "radial-gradient(65% 42% at 18% 0%, rgba(14,165,233,0.18), transparent)"
  tones:
    blue: ["#38BDF8", "#2563EB"]
    indigo: ["#818CF8", "#4F46E5"]
    violet: ["#A78BFA", "#7C3AED"]
    green: ["#34D399", "#059669"]
    orange: ["#FBBF24", "#F97316"]
    red: ["#F87171", "#DC2626"]
    graphite: ["#71717A", "#3F3F46"]
typography:
  fontFamily: "Segoe UI Variable Text, Segoe UI Variable, Segoe UI, system-ui, sans-serif"
  display:
    fontSize: 20px
    fontWeight: 600
  h1:
    fontSize: 15.5px
    fontWeight: 600
  body:
    fontSize: 14px
    lineHeight: 20px
  label:
    fontSize: 12px
    lineHeight: 16px
rounded:
  sm: 7px
  md: 10px
  lg: 12px
  panel: 16px
---
## Overview

**Rclone-Sync Studio Gloss** design system adapted from `dincenzo2-wq/Rclone-Sync` (`rclone-ui/src/components/look`) for **Z-Station Studio**:
- **Canvas & Ambient Wash:** Deep `#121212` obsidian canvas with a soft top-left radial Sky/Blue tone wash (`#2E0EA5E9` fading to transparent).
- **Floating Panels:** `rounded-2xl` (`16px`) `#18181B` cards with crisp translucent hairline borders (`#14FFFFFF`) and soft elevation shadows.
- **Glossy IconTile Squircles:** Semantic tone gradients (Blue for Brand/Library, Violet for Bins/Cache, Indigo for Audio Player, Green for Sync/Updates, Orange for Tags, Red for Danger, Graphite for Tools) with a 1px top specular highlight (`#4DFFFFFF`).
- **Lit-From-Above CTAs (`toneButton`):** Primary buttons, active filter pills, active tag chips, and dialogs use vertical Sky-to-Blue (`#38BDF8` → `#2563EB`) glossy gradients with crisp white text.
