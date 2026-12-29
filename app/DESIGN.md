# The look of the staff pages

Taken from bellabona.com on 28 December 2026: the home page, the Command Center page, the quote form, and the site's own stylesheet. The Command Center page shows Bella&Bona's customer dashboard, so our pages follow that layout. `app/globals.css` holds everything below.

## What the website does

| Part | bellabona.com | Here |
| --- | --- | --- |
| Font | Figtree everywhere. Headings are weight 500, never bold, with tight letter spacing (about -0.02em) | The same. Served from our own app, not from Google |
| Sizes | Headline 60 px, section 48 px, card title 24 to 32 px, text 14 to 18 px | Smaller, because people work here: 36, 24, 18 and 16 px |
| Layout | Wide, 1200 px, white and grey sections in turn. The Command Center has a cream menu on the left and white cards | The Command Center layout |
| Buttons | Fully round. Green with white text, lime on dark green, white as second choice | Green for the one main action, white with a thin green line for the rest, light grey for `quiet` |
| Cards | White, 20 to 32 px corners, thin line or hardly any shadow | White, 20 px corners, thin line, no shadow |
| Form fields | 12 px corners, 52 px high | 12 px corners, 40 px high, with a darker line so that the field is easy to see |
| Tabs | Round grey bar, chosen tab in cream or lime | `segments`, chosen one in lime |
| Small labels | Round, lime | Lime for scores; soft green, orange and red for states, as in the Command Center |
| Movement | Colour changes in 0.2 s | The same |
| Dark mode | None | None |

## Colours

| Name | Value | Use |
| --- | --- | --- |
| `--green` | #024930 | Main action, links, section titles, chosen menu item |
| `--green-hover` | #0a5b3d | Main action under the pointer |
| `--green-dark` | #043020 | Large dark areas, text on lime |
| `--lime` | #e5ffa6 | Chosen tab, score. Never as text on white |
| `--cream` | #f9ffe9 | Menu, quiet highlight |
| `--mist` | #f2f3f3 | Grey areas, board columns |
| `--pink`, `--blush` | #feaccf, #fff0ed | Small accents, reading aids |
| `--ink`, `--muted` | #141414, #5f6b64 | Text, secondary text |
| `--line`, `--field`, `--good`, `--wait`, `--bad` | see the file | Ours. The website has no names for these |

## How to use it

Plain `button`, `input`, `select`, `table`, `h1` to `h3` and links look right on their own. In a CSS module, take shared parts by name:

```css
.save { composes: primary from global; }
.panel { composes: card from global; }
.waiting { composes: tag wait from global; }   /* also: tag good, tag bad */
.cities { composes: segments from global; }
```

A link that goes to another page, opens another site or downloads something is a button, and so is a `summary` that opens a section. Use the global classes directly:

```tsx
<Link className="button" href="…">Approve drafts</Link>
<a className="button small" href="…" target="_blank">Open</a>     {/* small: in tables and beside text; ↗ comes by itself */}
<Link className="button small back" href="…">All companies</Link>  {/* ← comes by itself */}
<div className="actions">…</div>                                   {/* a row of buttons */}
```

They are cream with green text and turn lime under the pointer. Names in lists, sources of facts and words inside a sentence stay plain links.

One main action per area. The public calculator (`app/b4_inbound`) keeps its own look on purpose: it says that it is not an official Bella&Bona website, so it must not look like one.
