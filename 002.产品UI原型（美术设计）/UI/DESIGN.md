---
name: 简账
colors:
  surface: '#f8f9ff'
  surface-dim: '#cbdbf5'
  surface-bright: '#f8f9ff'
  surface-container-lowest: '#ffffff'
  surface-container-low: '#eff4ff'
  surface-container: '#e5eeff'
  surface-container-high: '#dce9ff'
  surface-container-highest: '#d3e4fe'
  on-surface: '#0b1c30'
  on-surface-variant: '#3d4a42'
  inverse-surface: '#213145'
  inverse-on-surface: '#eaf1ff'
  outline: '#6d7a72'
  outline-variant: '#bccac0'
  surface-tint: '#006c4a'
  primary: '#006948'
  on-primary: '#ffffff'
  primary-container: '#00855d'
  on-primary-container: '#f5fff7'
  inverse-primary: '#68dba9'
  secondary: '#515f74'
  on-secondary: '#ffffff'
  secondary-container: '#d5e3fc'
  on-secondary-container: '#57657a'
  tertiary: '#9b3e3b'
  on-tertiary: '#ffffff'
  tertiary-container: '#ba5551'
  on-tertiary-container: '#fffbff'
  error: '#ba1a1a'
  on-error: '#ffffff'
  error-container: '#ffdad6'
  on-error-container: '#93000a'
  primary-fixed: '#85f8c4'
  primary-fixed-dim: '#68dba9'
  on-primary-fixed: '#002114'
  on-primary-fixed-variant: '#005137'
  secondary-fixed: '#d5e3fc'
  secondary-fixed-dim: '#b9c7df'
  on-secondary-fixed: '#0d1c2e'
  on-secondary-fixed-variant: '#3a485b'
  tertiary-fixed: '#ffdad7'
  tertiary-fixed-dim: '#ffb3ae'
  on-tertiary-fixed: '#410004'
  on-tertiary-fixed-variant: '#7f2928'
  background: '#f8f9ff'
  on-background: '#0b1c30'
  surface-variant: '#d3e4fe'
  budget-normal: '#059669'
  budget-warning: '#D97706'
  budget-over: '#DC2626'
  category-coral: '#FF6B6B'
typography:
  display-lg:
    fontFamily: Inter
    fontSize: 36px
    fontWeight: '700'
    lineHeight: 44px
    letterSpacing: -0.02em
  display-lg-mobile:
    fontFamily: Inter
    fontSize: 28px
    fontWeight: '700'
    lineHeight: 36px
    letterSpacing: -0.02em
  headline-lg:
    fontFamily: Inter
    fontSize: 24px
    fontWeight: '600'
    lineHeight: 32px
    letterSpacing: -0.01em
  headline-md:
    fontFamily: Inter
    fontSize: 20px
    fontWeight: '600'
    lineHeight: 28px
  headline-sm:
    fontFamily: Inter
    fontSize: 18px
    fontWeight: '600'
    lineHeight: 26px
  title-lg:
    fontFamily: Inter
    fontSize: 16px
    fontWeight: '600'
    lineHeight: 24px
  title-md:
    fontFamily: Inter
    fontSize: 15px
    fontWeight: '500'
    lineHeight: 22px
  body-lg:
    fontFamily: Inter
    fontSize: 16px
    fontWeight: '400'
    lineHeight: 24px
  body-md:
    fontFamily: Inter
    fontSize: 14px
    fontWeight: '400'
    lineHeight: 20px
  body-sm:
    fontFamily: Inter
    fontSize: 13px
    fontWeight: '400'
    lineHeight: 18px
  label-lg:
    fontFamily: Inter
    fontSize: 14px
    fontWeight: '500'
    lineHeight: 20px
  label-md:
    fontFamily: Inter
    fontSize: 12px
    fontWeight: '500'
    lineHeight: 16px
  label-sm:
    fontFamily: Inter
    fontSize: 11px
    fontWeight: '500'
    lineHeight: 14px
    letterSpacing: 0.02em
rounded:
  sm: 0.25rem
  DEFAULT: 0.5rem
  md: 0.75rem
  lg: 1rem
  xl: 1.5rem
  full: 9999px
spacing:
  gutter: 1rem
  margin: 1.5rem
  space-xs: 0.25rem
  space-sm: 0.5rem
  space-md: 1rem
  space-lg: 1.5rem
  space-xl: 2rem
---

## Brand & Style

本设计系统专为个人日常记账 Web 应用「简账」打造，面向注重隐私、追求高效与无负担记账体验的个人用户。整体采用**极简主义（Minimalism）**与**现代财务工具风（Corporate / Modern）**相结合的设计语言：克制、理性、高可读性，去除了冗余的装饰性视觉元素，让用户的注意力完全聚焦于收支记录与财务洞察。

- **情感基调**：冷静、清晰、可信赖、轻盈。
- **核心原则**：零阻力录入（Frictionless Entry）、数据对齐优先、克制的动效反馈（遵循系统减弱动态效果设置，无纯装饰性动画）。

## Colors

本设计系统以**浅色模式（Light Mode）**为主，采用柔和的中性灰白背景（如 `#F8FAFC` 画布与 `#FFFFFF` 卡片表面）搭配高对比度深色文字（`#0F172A`），确保正文对比度 ≥ 4.5:1、大字号文本 ≥ 3:1（符合 WCAG AA 标准）。同时支持暗色模式切换，暗色模式下严禁使用纯黑背景，并确保图表色彩在明暗主题下均清晰可辨。

- **主色调（翠绿 `#059669`）**：用于核心操作按钮、收入金额（如 `+¥5,000.00`）以及正常预算进度（使用率 < 80%）。
- **辅助色（板岩灰 `#475569`）与中性色（`#64748B`）**：用于次要操作、图标、辅助说明文字与分割线。
- **语义状态色**：
  - `budget-normal`（`#059669`）：预算健康状态（< 80%）。
  - `budget-warning`（`#D97706`）：接近超支预警（80% - 100%）。
  - `budget-over`（`#DC2626`）：已超支警示（> 100%）。
- **分类标识色**：如 `category-coral`（`#FF6B6B`），用于分类标签与统计图表，同一分类在所有报表中保持颜色一致。

## Typography

本设计系统选用 **Inter** 作为全局无衬线字体，兼顾桌面端高密度数据展示的清晰度与现代财务工具的冷静气质。

- **等宽数字（Tabular Numerals）**：所有金额、预算进度百分比、统计报表数字均必须启用 `font-variant-numeric: tabular-nums`，确保账单列表与多列报表中的数字严格垂直对齐。
- **金额输入与展示**：记账弹窗中的金额输入框使用 `display-lg`（移动端为 `display-lg-mobile`）并采用右对齐排版，突出核心录入信息。
- **移动端防缩放**：所有移动端表单输入框字号不得低于 `16px`（`body-lg`），以防止 iOS Safari 自动触发页面缩放。

## Layout & Spacing

本设计系统采用**桌面端固定侧边栏 + 居中流式内容区**的布局哲学，在 `320px ~ 2560px` 视口范围内保持充足留白与清晰的信息密度：

- **桌面端（`≥ 1024px`）**：左侧为固定宽度导航栏，右侧为主内容区，内容容器最大宽度限制为 `960px` 并水平居中。内部采用 12 列流式网格系统，`gutter` 为 `1rem`（16px），外边距 `margin` 为 `1.5rem`（24px）。
- **平板端（`768px - 1023px`）**：侧边栏可收起或转为顶部导航，内容区保持 `1.5rem` 边距并按 8 列自适应重排。
- **移动端（`< 768px`）**：切换为固定底部标签栏（4 个主标签 + 1 个居中凸起的快捷记账按钮），并适配 `env(safe-area-inset-*)` 安全区域。所有可交互元素点击热区均不小于 `44×44 px`。

## Elevation & Depth

本设计系统通过**色调分层（Tonal Layers）**与**低对比度描边（Low-Contrast Outlines）**构建克制的空间层次，避免厚重的阴影干扰数据阅读：

- **基础画布与卡片**：底层画布使用柔和的灰白色，数据卡片使用纯白色表面，并辅以 `1px solid rgba(15, 23, 42, 0.08)` 的极细微边框来界定边界。
- **浮层与抽屉**：快捷记账抽屉、账单详情弹窗与预算编辑模态框使用轻柔的环境阴影（`0 12px 32px -4px rgba(15, 23, 42, 0.08)`）与背景遮罩，明确区分前景操作与底层内容。
- **动效规范**：抽屉进出与列表项插入过渡时间控制在 `200~300ms`；新保存的账单在首页列表顶部提供 `3s` 的柔和背景高亮提示；严格响应系统的 `prefers-reduced-motion` 设置。

## Shapes

本设计系统采用**适中圆角（Rounded，`0.5rem` / 8px 基础圆角）**，在现代软件的亲和力与财务工具的严谨感之间取得平衡：

- **基础组件（`0.5rem` / 8px）**：按钮、输入框、下拉菜单与列表项高亮态。
- **卡片与容器（`1rem` / 16px，`rounded-lg`）**：概览卡片、预算进度卡片、报表容器。
- **大型浮层（`1.5rem` / 24px，`rounded-xl`）**：桌面端模态框与移动端底部抽屉顶部圆角。

## Components

- **按钮（Buttons）**：主按钮使用主色调 `#059669` 填充搭配白色文字；次要按钮使用浅灰底色或 `1px` 细边框；所有按钮最小尺寸保持 `≥ 44×44 px`（桌面端紧凑场景亦需保证足够点击热区）。
- **分类标签与徽章（Chips）**：采用轻量级胶囊或 `8px` 圆角标签，左侧嵌入 Emoji 图标（支持 60+ 预设及自定义 Emoji），背景使用对应分类色（如 `#FF6B6B`）的 10% 透明度填充，文字使用高对比度深色或对应分类深色。
- **账单列表（Lists）**：单行或双行紧凑布局，左侧为分类 Emoji 与商户/备注，右侧为右对齐的等宽数字（`tabular-nums`）金额；收入金额使用 `#059669` 并带 `+` 前缀，支出使用高对比度深色。
- **复选框与单选框（Checkboxes & Radios）**：选中态使用主色调 `#059669`，未选中态使用 `1.5px` 中性灰边框，切换状态带有平滑过渡。
- **输入框（Input Fields）**：默认高度 `44px`，内边距充足，聚焦态使用主色调描边；金额输入框采用大字号右对齐，支持快捷数字键盘与算式输入。
- **卡片（Cards）**：包含收支概览卡片与预算进度卡片。预算进度条根据使用率自动切换语义色：`< 80%` 为翠绿 `#059669`，`80% - 100%` 为琥珀橙 `#D97706`，`> 100%` 为警示红 `#DC2626`。