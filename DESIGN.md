---
name: Assetta
description: A live control room for a rental portfolio, in navy and signal orange.
colors:
  navy-ink: "#00144A"
  signal-orange: "#F97420"
  paper: "#FFFFFF"
  cloud: "#F4F6FB"
  slate-ink: "#353841"
  muted-slate: "#4A5470"
  hairline: "#DCE0EA"
  paid-green: "#16A249"
  pending-amber: "#FACD19"
  overdue-red: "#EF4444"
typography:
  display:
    fontFamily: "Plus Jakarta Sans, system-ui, sans-serif"
    fontSize: "3rem"
    fontWeight: 800
    lineHeight: 1.05
    letterSpacing: "-0.025em"
  headline:
    fontFamily: "Plus Jakarta Sans, system-ui, sans-serif"
    fontSize: "1.875rem"
    fontWeight: 800
    lineHeight: 1.15
    letterSpacing: "-0.025em"
  title:
    fontFamily: "Plus Jakarta Sans, system-ui, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 700
    lineHeight: 1.4
  body:
    fontFamily: "Plus Jakarta Sans, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.6
  label:
    fontFamily: "Plus Jakarta Sans, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 600
    lineHeight: 1.3
rounded:
  sm: "4px"
  md: "6px"
  lg: "8px"
  xl: "12px"
  2xl: "16px"
  full: "9999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
  xl: "32px"
components:
  button-primary:
    backgroundColor: "{colors.navy-ink}"
    textColor: "{colors.paper}"
    rounded: "{rounded.md}"
    padding: "8px 16px"
    height: "40px"
  button-action:
    backgroundColor: "{colors.signal-orange}"
    textColor: "{colors.navy-ink}"
    rounded: "{rounded.lg}"
    padding: "0 24px"
    height: "48px"
  button-outline:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.navy-ink}"
    rounded: "{rounded.md}"
    padding: "8px 16px"
    height: "40px"
  input:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.slate-ink}"
    rounded: "{rounded.md}"
    padding: "8px 12px"
    height: "40px"
  card:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.slate-ink}"
    rounded: "{rounded.lg}"
    padding: "24px"
  badge-paid:
    backgroundColor: "{colors.paid-green}"
    textColor: "{colors.paper}"
    rounded: "{rounded.full}"
    padding: "2px 10px"
  badge-overdue:
    backgroundColor: "{colors.overdue-red}"
    textColor: "{colors.paper}"
    rounded: "{rounded.full}"
    padding: "2px 10px"
  nav-item-active:
    backgroundColor: "{colors.navy-ink}"
    textColor: "{colors.paper}"
    rounded: "{rounded.xl}"
    size: "48px"
---

# Design System: Assetta

## Overview

**Creative North Star: "The Control Room"**

Assetta is where an owner sees the true state of every property at a glance and acts in one move. The interface behaves like a well-run control room: live figures, status always visible, nothing decorative standing between the owner and what needs doing. Calm at rest, decisive when something needs attention.

Density is moderate and purposeful. Screens lead with the numbers and states that matter (rent collected, who owes, what goes out next), then the detail beneath. Brand lives in precision: navy ink for structure and authority, one signal orange for the action that matters, and status colours that mean exactly one thing each.

Surfaces are flat, drawn with crisp hairlines and tonal backgrounds. Depth is reserved for things that float above the page.

**Key Characteristics:**
- One navy, one orange, three status colours, and a quiet neutral ramp.
- Plus Jakarta Sans throughout, extra-bold and tight for figures and headings.
- Flat surfaces with 1px hairlines; shadows only on floating layers.
- Firm, precise corners: small radii on controls, slightly larger on containers.
- Status first: Paid, Pending and Overdue are always visible beside the thing they describe.

## Colors

A restrained palette: navy carries the structure, orange signals the action, and status colours carry meaning, never decoration.

### Primary
- **Navy Ink**: the brand. Primary buttons, active navigation, headings and key figures, focus rings in the app. In dark mode it lightens to a soft navy (`--primary: 224 70% 72%`) with Navy Ink text on it, so it stays readable on dark surfaces.

### Secondary
- **Signal Orange**: the call to act. The one most important action on a screen (start trial, send, pay), the landing page's call to action and key highlights. Text on orange is Navy Ink, never white.

### Neutral
- **Paper**: cards, inputs, dialogs and the landing page background.
- **Cloud**: the app's page background and alternating landing sections. It separates layers without lines.
- **Slate Ink**: body text in the app.
- **Muted Slate**: secondary text, captions, helper text and timestamps.
- **Hairline**: every border and divider.

### Status
- **Paid Green**: paid, sent and success states.
- **Pending Amber**: pending and due-soon states. Text on it is Slate Ink.
- **Overdue Red**: overdue, failed and destructive actions.

### Named Rules
**The One Signal Rule.** Signal Orange marks one action per screen region. If two things are orange, neither is.

**The Status Means Status Rule.** Green, amber and red appear only for rent, delivery and error states, never as decoration or chart colour for unrelated series.

## Typography

**Display Font:** Plus Jakarta Sans (with system-ui, sans-serif)
**Body Font:** Plus Jakarta Sans (with system-ui, sans-serif)

**Character:** A geometric sans that reads as confident and modern at extra-bold weights and stays clear at small sizes on phones. One family keeps the landing page and the app speaking with one voice.

### Hierarchy
- **Display** (800, 3rem, 1.05): landing hero headline only.
- **Headline** (800, 1.875–2.25rem, 1.15): section headings and page titles.
- **Title** (700, 1.125rem, 1.4): card titles, dialog titles, list headings.
- **Body** (400, 1rem, 1.6): running text, kept to about 65–75 characters a line on wide screens. Inputs use 1rem on phones so iOS does not zoom.
- **Label** (600, 0.75rem, 1.3): badges, table headers, captions and small metadata, in sentence case.

### Named Rules
**The Figures Lead Rule.** Money and counts are set larger and bolder than their labels: the number first, the label beneath or beside it in Muted Slate.

## Layout

The app is a fixed icon rail on the left (80px from the small breakpoint up, a sheet menu on phones), a header, and a scrolling main area capped at 1280px. Page gutters are 16px on phones and 32px from the small breakpoint up. The landing page uses a 1152px column with 16px phone gutters and 24px from the small breakpoint.

Spacing follows a 4px base: 8px between related items, 16px between groups, 24px inside cards, 32px and up between sections. Grids collapse to one column on phones; dashboards use two to four columns on wide screens. No page scrolls sideways at 360px wide.

## Elevation & Depth

Flat by default. Depth comes from tonal layering (Paper on Cloud) and 1px Hairline borders. Shadows belong only to layers that float above the page: menus, popovers, dialogs, toasts, and the landing hero's product preview.

### Shadow Vocabulary
- **Float** (`box-shadow: 0 10px 30px -12px rgba(0, 20, 74, 0.25)`): menus, popovers, dialogs, toasts.
- **Showcase** (`box-shadow: 0 24px 60px -20px rgba(0, 20, 74, 0.28)`): the landing hero's product preview only.

### Named Rules
**The Flat-At-Rest Rule.** A card, panel or list never carries a shadow just to look lifted. If something needs to stand out, give it a border, a tone or a status, not a shadow.

## Shapes

Precise, gently softened corners. Controls (buttons, inputs, selects) use 6px. Cards and panels use 8px. Navigation tiles and landing feature panels use 12–16px. Badges and status dots are fully round. Borders are always 1px Hairline; there are no double borders or nested framed boxes.

## Components

### Buttons
Firm and decisive.
- **Shape:** precise corners (6px), 40px tall; 36px small, 44px large.
- **Primary:** Navy Ink with white text, for the main action in app screens.
- **Action:** Signal Orange with Navy Ink bold text, 48px tall with 8px corners, for the single most important action (landing calls to action, send, pay).
- **Outline:** Paper with a Hairline border and navy text, for secondary actions.
- **Hover / Focus:** a slightly darker fill on hover; a 2px Navy Ink focus ring with a 2px offset, always visible on keyboard focus.
- **Destructive:** Overdue Red with white text, only behind a confirmation.

### Chips and badges
- **Style:** fully round, 12px semibold label, solid status fill.
- **State:** Paid (green), Pending (amber, dark text), Overdue (red), Expired or neutral (Cloud with Slate Ink).

### Cards / Containers
- **Corner Style:** 8px.
- **Background:** Paper on a Cloud page.
- **Shadow Strategy:** none at rest (see Elevation & Depth).
- **Border:** 1px Hairline.
- **Internal Padding:** 24px; 16px on dense lists and phones.

### Inputs / Fields
- **Style:** Paper background, 1px Hairline border, 6px corners, 40px tall, Muted Slate placeholder.
- **Focus:** 2px Navy Ink ring with offset.
- **Error / Disabled:** Overdue Red border and helper text for errors; 50% opacity when disabled.

### Navigation
- **Rail:** 48px icon tiles with 12px corners; Muted Slate at rest, Cloud fill on hover, Navy Ink fill with white icon when active, with a short white bar on the left edge. Labels appear as tooltips.
- **Phones:** a sheet menu from the header, labels written out.

### Status Row (signature)
The recurring pattern of a person or property with its live status: name and detail on the left, the figure in bold on the right (red when overdue), and a status badge. Used in the dashboard, tenant lists, Coming up and Recently sent.

## Do's and Don'ts

### Do:
- **Do** use Navy Ink (#00144A) for every primary button, active nav item, focus ring and heading.
- **Do** keep Signal Orange (#F97420) to one action per screen region, with Navy Ink text on it.
- **Do** show rent status beside every tenant and figure it describes.
- **Do** separate layers with Paper on Cloud and 1px Hairline borders.
- **Do** set money and counts in bold, larger than their labels.

### Don't:
- **Don't** bring back the old app blue (#1B4F98), off-palette Tailwind blues, or PT Sans. Use `primary` and `font-body`.
- **Don't** use the `accent` token as a brand colour. It is the quiet navy tint for hover and focus; use `brand-orange` for Signal Orange.
- **Don't** put shadows on cards or panels at rest (current drift: `shadow-lg` and `shadow-xl` on settings cards and the active rail tile, and the `glass-card` blur look).
- **Don't** use green, amber or red for anything but status.
- **Don't** put white text on Signal Orange.
