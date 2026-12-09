---
name: z-station-design-system
description: Official Rclone-Sync Studio Gloss design system for Z-Station Studio (WPF / WinUI / Desktop). Activate whenever designing, restyling, adding new views, modals, panels, controls, or UI components for Z-Station Studio so all UI strictly follows the obsidian + ambient Sky/Blue tone-wash + glossy IconTile + rounded-2xl Panel aesthetic.
---

# Z-Station Studio — Rclone-Sync Studio Gloss Design System

Source of truth in code: `NativeApp/Themes/ZStationDesignSystem.xaml` (merged globally in `NativeApp/App.xaml`).
Visual DNA adapted from `Rclone-Sync` (`rclone-ui/src/components/look`) and tailored for **Z-Station Studio** (Audio, SFX, Video & Media Library).

---

## 1. Visual Philosophy & Core Principles

1. **Deep Obsidian Canvas + Ambient Radial Tone-Wash:**
   - Base window canvas is `#121212` (warm-neutral deep obsidian, never harsh `#000000` and never washed-out blue-gray).
   - A subtle top-left radial **Tone-Wash** (`AppToneWashBrush`: `#2E0EA5E9` → `#120EA5E9` → `#000EA5E9`, centered at `0.16, 0.0`) washes softly behind the titlebar, header, and tag strip.
2. **Floating `rounded-2xl` Panels with Translucent Hairlines:**
   - Primary content regions (Media Canvas, Bottom Player, Modals, Popups) are elevated `#18181B` cards with `CornerRadius="16"`, `1px` translucent hairline borders (`#14FFFFFF`), hover borders (`#29FFFFFF`), and soft black drop shadows.
3. **Glossy Gradient `IconTile` Squircles:**
   - Key branding, section icons, sidebar utilities, and dialog icons sit inside a vertical gradient squircle (`CornerRadius="6"` for `22px`, `"7"` for `24px`, `"10"` for `34–40px`) with a `1px` top specular gloss highlight (`BorderBrush="#4DFFFFFF"`, `BorderThickness="0,1,0,0"`) and crisp white vector icon (`#FFFFFFFF`).
4. **Lit-From-Above Gradient CTAs (`toneButton`):**
   - Primary buttons, active media type filters, active view-mode switches, and active tag chips use `ToneBlueGradient` (`#38BDF8` → `#2563EB`) with top highlight `#4DFFFFFF` and crisp white text `#FFFFFFFF`.
5. **Tactile Frosted Secondary Controls:**
   - Secondary buttons, pills, and toggles use translucent frosted dark surfaces (`#0DFFFFFF` idle, `#17FFFFFF` hover, `#09FFFFFF` pressed) with subtle `#14FFFFFF` hairline borders and `CornerRadius="10"`.

---

## 2. Color & Surface Tokens (`ZStationDesignSystem.xaml`)

| Role | Resource Key | Hex / Value | Usage |
| :--- | :--- | :--- | :--- |
| Window Canvas | `AppCanvasBg` | `#FF121212` | Root window background |
| Translucent Sidebar | `AppSurfacePane` | `#D9161616` | Left navigation & bin sidebar |
| Elevated Panel / Modal | `AppSurfaceElevated`, `AppModalBg` | `#FF18181B` | Center canvas, player bar, modals |
| Media Card Surface | `AppSurfaceCard` | `#FF1C1C20` | Thumbnail grid cards, sub-cards |
| Media Card Hover | `AppSurfaceCardHover` | `#FF232329` | Card hover state |
| Hairline Border | `AppBorderSubtle` | `#14FFFFFF` | Panel rings, dividers, resting controls |
| Hover Border | `AppBorderHover` | `#29FFFFFF` | Hovered cards, popups |
| Gloss Top Specular | `GlossTopBorder` | `#4DFFFFFF` | `0,1,0,0` top rim on `IconTile` & `PrimaryButton` |
| Control Idle / Hover | `AppControlBg` / `AppControlHover` | `#0DFFFFFF` / `#17FFFFFF` | Frosted toolbar chips & ghost buttons |
| Primary Text | `AppTextPrimary` | `#FFFAFAFA` | Titles, filenames, primary labels |
| Secondary Text | `AppTextSecondary` | `#FFA1A1AA` | Metadata, inactive pills, captions |
| Muted Text | `AppTextMuted` | `#FF71717A` | Placeholders, shortcuts, empty hints |
| Primary Accent | `AppAccentBrush` | `#FF38BDF8` | Selected rings, active icons, focus ring |
| Tinted Selection Bg | `AppAccentTintedBg` | `#1C0EA5E9` | Selected list rows, pinned toggles |
| Tinted Selection Border | `AppAccentTintedBorder` | `#4738BDF8` | Selected row/toggle outline |

### Semantic Tone Gradients (Vertical `0,0` → `0,1`)

| Tone | Resource Key | Top Stop | Bottom Stop | Semantic Domain in Z-Station |
| :--- | :--- | :--- | :--- | :--- |
| **Blue** | `ToneBlueGradient` | `#38BDF8` | `#2563EB` | Brand logo, Primary CTA, All Media, Active pills, Waveform |
| **Indigo** | `ToneIndigoGradient` | `#818CF8` | `#4F46E5` | Now Playing audio badge, Playback accents |
| **Violet** | `ToneVioletGradient` | `#A78BFA` | `#7C3AED` | Folders & Bins header, Cache Manager |
| **Green** | `ToneGreenGradient` | `#34D399` | `#059669` | Auto-Update, Sync success, Live `StatusDot` |
| **Orange** | `ToneOrangeGradient` | `#FBBF24` | `#F97316` | Tag Manager, Warnings |
| **Red** | `ToneRedGradient` | `#F87171` | `#DC2626` | Destructive actions, Delete, Errors |
| **Graphite** | `ToneGraphiteGradient` | `#71717A` | `#3F3F46` | Keyboard Shortcuts, System utilities |

---

## 3. Layout Architecture (2-Column Studio Shell)

- **Top TitleBar & Transparent Header:**
  - Slim `32px` `ui:TitleBar` over the ambient `AppToneWashBrush`.
  - Transparent Search & Quick-Action bar (`SearchBox` with `Ctrl+F` pill, Sidebar toggle, `Ghim`, `Quét lại`).
  - Transparent Tag Chips strip directly below (never wrap in a heavy opaque bar).
- **Left Sidebar (`Width="268"`, `MinWidth="220"`):**
  - **Row 0 (Header & Actions):** Section label (`THƯ MỤC & BIN` with `22px` Violet `IconTile`), spacious 3-column action row (`Bin` / `Thư mục` / `File` — never let labels clip!), and `Gồm cả thư mục con` on its own dedicated row so it never collides with the header.
  - **Row 1 (Scrollable Tree):** `Thư viện gốc (Tất cả SFX)` card with `24px` Blue `IconTile` + rounded-full count pill, followed by `FolderTreeView`.
  - **Row 2 (Pinned Bottom Utility Dock):** Separated by a `1px` `#14FFFFFF` top hairline. Uses `SidebarUtilityNavButtonStyle` for `Quản lý Tag` (Orange), `Quản lý Cache` (Violet + size badge), `Cập nhật` (Green + version badge + green `StatusDot`), and `Phím tắt` (Graphite + `F1`).
- **Center Floating Media Panel:**
  - `CornerRadius="16"`, `Background="{DynamicResource AppSurfaceElevated}"`, `BorderBrush="{DynamicResource AppBorderSubtle}"`.
  - Toolbar uses green `7px` `StatusDot` counter pill, frosted toggles, and `ToneBlueGradient` active segmented pills (`Tất cả | Audio | Video | Ảnh | Design` and `File / Danh sách | Thumbnail`).
  - Thumbnail Grid cards use `CornerRadius="14"`, `BorderThickness="1"`, `#1C1C20` background, `#14FFFFFF` border, `#29FFFFFF` hover border, and `#38BDF8` selected border.
- **Bottom Player & Waveform Panel:**
  - Floating `CornerRadius="16"` card with soft shadow, `24px` Indigo `IconTile` next to `NowPlayingTitle`, Sky→Blue gradient `WaveformControl`, `PrimaryButton` (`ToneBlueGradient`) Play/Pause CTA, and frosted `DragHandleTarget`.

---

## 4. Reusable Component Recipes (WPF XAML)

### Glossy `IconTile`
```xml
<Border Width="24" Height="24" CornerRadius="7"
        Background="{StaticResource ToneBlueGradient}"
        BorderBrush="{StaticResource GlossTopBorder}"
        BorderThickness="0,1,0,0">
    <Path Data="{StaticResource IconAudioWave}" Stroke="#FFFFFFFF" StrokeThickness="1.8"
          Width="12" Height="12" Stretch="Uniform" HorizontalAlignment="Center" VerticalAlignment="Center"/>
</Border>
```

### Floating `Panel` Card
```xml
<Border Background="{DynamicResource AppSurfaceElevated}"
        BorderBrush="{DynamicResource AppBorderSubtle}"
        BorderThickness="1"
        CornerRadius="16"
        Padding="16">
    <!-- Content -->
</Border>
```

### Sidebar Utility Button
```xml
<Button Style="{StaticResource SidebarUtilityNavButtonStyle}" Click="Action_Click">
    <DockPanel LastChildFill="True">
        <Border DockPanel.Dock="Right" Background="{DynamicResource AppSurfaceSubtle}"
                BorderBrush="{DynamicResource AppBorderSubtle}" BorderThickness="1"
                CornerRadius="10" Padding="7,1" VerticalAlignment="Center">
            <TextBlock Text="Badge" FontSize="11" Foreground="{DynamicResource AppTextMuted}"/>
        </Border>
        <StackPanel Orientation="Horizontal" VerticalAlignment="Center">
            <Border Width="22" Height="22" CornerRadius="6"
                    Background="{StaticResource ToneVioletGradient}"
                    BorderBrush="{StaticResource GlossTopBorder}" BorderThickness="0,1,0,0" Margin="0,0,9,0">
                <ui:SymbolIcon Symbol="Database16" FontSize="12" Foreground="#FFFFFFFF"/>
            </Border>
            <TextBlock Text="Label" VerticalAlignment="Center"/>
        </StackPanel>
    </DockPanel>
</Button>
```

---

## 5. Strict Anti-Patterns (NEVER DO THESE)

- **NEVER** use stark white `#F4F4F5` / `#FFFFFF` backgrounds with black text for active pills, view switchers, or checkboxes — always use `ToneBlueGradient` + `#FFFFFFFF` text (or `#1C0EA5E9` tinted fill + `#4738BDF8` border for subtle toggles).
- **NEVER** use thick light-gray borders (`#D1D5DB`, `#E2E5EA`) on dark controls — always use translucent white hairlines (`#14FFFFFF` idle, `#29FFFFFF` hover).
- **NEVER** reintroduce the deprecated Neutral Graphite indigo `#5E6AD2` or old `design.md` tokens — all new UI must consume `Themes/ZStationDesignSystem.xaml`.
- **NEVER** place a checkbox on the same narrow horizontal line as a sidebar section header — stack cleanly to prevent text overlap or clipping at `220–268px` width.
- **NEVER** hardcode opaque dark gray (`#27272A`, `#1E1E22`) in C# code-behind when `TryFindResource(...)` or translucent RGBA (`Color.FromArgb(0x0D, 0xFF, 0xFF, 0xFF)`) should be used.
