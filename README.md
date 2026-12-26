# Back Row

**Some words never reach the back row.** Back Row lets you sit in any seat of a classroom, hear what that student hears, and find the cheapest way to fix the room.

![Your essay is due on (missing) and you (missing) sources](docs/thumbnail.png)

## The problem

A student at the back can fail to follow a lesson that was explained perfectly well at the front. Hard walls echo, windows let the street in, and the sounds that go first are the quiet ones that separate "sixteen" from "sixty". Young children, students learning in a second language and students with some hearing loss lose the most. From the outside it looks like not paying attention.

Schools rarely know, because nobody sits in every seat with a microphone. And when they do ask, the answer is usually an expensive ceiling.

## Who it is for

- **Students and student councils** who want to show, not just say, that they cannot hear.
- **Teachers** choosing where people sit and what to change this week.
- **Whoever holds the budget**, who gets a one-page request with a price on it.

## What it does

**Hear it**

| | |
|---|---|
| **Any seat** | Press *Listen from here* and move the ear. The sentence loses letters as the sound loses them. Lines in English, Spanish, French and Portuguese, or in your own voice. |
| **Sit in the room** | A 3D classroom from your own measurements. Take a seat, look around, and the sound turns with your head. |
| **Listening test** | Eighteen words from hidden seats. Find out where you were sitting afterwards. |
| **A year from this seat** | Everything a teacher says in a day, with the words this seat loses picked out. |

**Fix it**

| | |
|---|---|
| **Find the cause** | Each seat splits its missing words between echo, noise and distance. |
| **Spend well** | Set a budget. The app scores every combination of twelve fixes (up to 3,072) and shows the best. Several are free. |
| **The whole school** | One budget, split over every room so that the most students can hear. |
| **Fair seating** | A weekly rota that shares the bad seats out. It costs nothing. |
| **Ask for it** | A one-page request to print, the sound before and after as a file, or a picture to post. |

**Prove it**

| | |
|---|---|
| **Measure your room** | One clap gives the echo. A quiet recording and a talking one give the noise. Any phone works. |
| **Class check** | The teacher reads twelve words, students tap what they heard on their phones, and the map fills with real answers. Works on paper too, and with words in any language. |
| **Live wall** | Put it on the projector. The microphone listens and the words fade as the class gets louder. |

Everything except joining a class check from another device works with no internet after the first visit. There are no accounts, no names and no keys.

## Run it

You need [Node.js](https://nodejs.org) 20.19 or newer.

```bash
npm install
npm run dev        # http://localhost:5173
```

Build and look at the finished site:

```bash
npm run build      # writes dist/
npm run preview    # http://localhost:4173
```

`dist/` is a plain static site. Drop it on Netlify, Vercel, Cloudflare Pages, GitHub Pages or any web server. The microphone and the class check need `https`, which all of those give you.

```bash
npm test           # 53 tests, about ten seconds
```

### Settings

All optional. Copy `.env.example` to `.env`.

| Name | What it does |
|---|---|
| `VITE_REPO_URL` | Shows a Repo link in the footer |
| `VITE_SITE_URL` | Full address for link previews |
| `VITE_PEER_HOST`, `_PORT`, `_PATH`, `_KEY` | Your own [PeerJS server](https://github.com/peers/peerjs-server) for the class check. Without it the free public one is used |

## Try this first

1. Press **Listen from here**. You are in the last row. Headphones help.
2. Press **Front row**, then **Back row**, while it plays.
3. Press **Sit here**. Drag to look around the room.
4. Open **Fix**, leave the budget at 200 and press **Apply to the room**. Watch the curtains close. Flip between **Today** and **With changes**.
5. Open **School** and drag the budget.
6. Take the **Listening test**.

Or press **Demo** in the footer and watch it do most of that by itself in about a minute.

The room opens as a 3D model on computers that can draw it, and as a plan everywhere else. Switch with **Plan** and **Model**. On the plan you can also drag the walls.

Shortcuts: `Space` listen, `F` front, `B` back, `V` sit down or stand up, `M` plan or model, `S` one student, `1` to `5` panels, `D` lights, `L` copy link, `Ctrl/Cmd K` find anything, `Ctrl/Cmd Z` undo. Arrow keys walk between desks.

## How far to trust it

The model was compared with [pyroomacoustics](https://github.com/LCAV/pyroomacoustics), an independent simulator, on 36 seats in nine rooms. The two agree to 0.03 on average on the 0 to 1 speech transmission index, and 0.07 at worst. It has not been compared with measurements in real classrooms, which is why the clap test and the class check are built in. Sample rooms are made up, and prices are starting guesses that you can type over.

The method, proofs and limits are in the app under **Notes & Proofs** and in [NOTES.md](NOTES.md).

## Credits

- Code: [React](https://react.dev), [Zod](https://zod.dev), [Zustand](https://github.com/pmndrs/zustand), [Three.js](https://threejs.org), [PeerJS](https://peerjs.com), [uqr](https://github.com/unjs/uqr), [Vite](https://vite.dev), [Vitest](https://vitest.dev)
- Typefaces: Besley and Libre Franklin, SIL Open Font License
- Voices: synthetic, from the open [Kokoro-82M](https://github.com/thewh1teagle/kokoro-onnx) model, Apache 2.0. Word timings by [PocketSphinx](https://github.com/cmusphinx/pocketsphinx)
- Research and standards: listed in [NOTES.md](NOTES.md)

## License

[MIT](LICENSE)
