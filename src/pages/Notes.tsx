import { useEffect, useMemo, useState, type ReactElement, type ReactNode } from 'react';
import cross from '../data/crosscheck.json';
import { DECAY_60, MODULATION, NF } from '../engine/bands.ts';
import { arrive, geometryOf, images } from '../engine/field.ts';
import { AGE_LABEL, wordsCaught } from '../engine/listeners.ts';
import { buildScene } from '../engine/scene.ts';
import { AGES } from '../engine/schema.ts';
import { useRoom } from '../state/room.ts';
import { Footer } from '../ui/Chrome.tsx';
import { TopBar } from '../ui/TopBar.tsx';

/** Formulas are plain MathML, drawn by the browser itself. */
const F = ({ label, children }: { label: string; children: string }): ReactElement => (
  <div className="formula" role="math" aria-label={label} dangerouslySetInnerHTML={{ __html: `<math display="block">${children}</math>` }} />
);

function Axes(p: { w: number; h: number; x: Array<[number, string]>; y: Array<[number, string]>; xl: string; yl: string; label: string; children: ReactNode }): ReactElement {
  return (
    <svg viewBox={`0 0 ${p.w} ${p.h}`} className="fig" role="img" aria-label={p.label}>
      {p.y.map(([v, t]) => (<g key={t}><line x1="44" x2={p.w - 8} y1={v} y2={v} className="grid" /><text x="38" y={v + 4} textAnchor="end">{t}</text></g>))}
      {p.x.map(([v, t]) => (<text key={t} x={v} y={p.h - 24} textAnchor="middle">{t}</text>))}
      <text x={(p.w + 36) / 2} y={p.h - 5} textAnchor="middle">{p.xl}</text>
      <text transform={`translate(11 ${(p.h - 40) / 2}) rotate(-90)`} textAnchor="middle">{p.yl}</text>
      {p.children}
    </svg>
  );
}

function CrossFigure(): ReactElement {
  const w = 460;
  const h = 330;
  const lo = 0.4;
  const hi = 0.8;
  const x = (v: number): number => 44 + ((v - lo) / (hi - lo)) * (w - 54);
  const y = (v: number): number => h - 42 - ((v - lo) / (hi - lo)) * (h - 54);
  const t = [0.4, 0.5, 0.6, 0.7, 0.8];
  return (
    <figure>
      <Axes w={w} h={h} label="This app against the reference simulator, 36 seats" x={t.map((v) => [x(v), v.toFixed(1)])} y={t.map((v) => [y(v), v.toFixed(1)])} xl="Index from pyroomacoustics" yl="Index from this app">
        <path className="band" d={`M${x(lo)} ${y(lo - 0.0)}L${x(hi - 0.03)} ${y(hi)}L${x(hi)} ${y(hi)}L${x(hi)} ${y(hi - 0.03)}L${x(lo + 0.03)} ${y(lo)}Z`} />
        <line x1={x(lo)} y1={y(lo)} x2={x(hi)} y2={y(hi)} className="grid diag" />
        {cross.rows.map((r, i) => <circle key={i} cx={x(r.reference)} cy={y(r.sti)} r="4" className={r.treated ? 'mark-dot' : 'mark-dot open'} />)}
      </Axes>
      <figcaption>
        {cross.summary.n} seats in nine versions of the sample rooms. Hollow dots are bare rooms, solid dots are treated ones. The band is 0.03 wide, about the smallest change a listener notices. Mean difference <span className="num">{cross.summary.meanAbsolute}</span>, largest <span className="num">{cross.summary.largest}</span>. The app leans <span className="num">{Math.abs(cross.summary.bias)}</span> low, so it errs towards "worse than it is".
      </figcaption>
    </figure>
  );
}

function CurveFigure(): ReactElement {
  const w = 460;
  const h = 280;
  const x = (v: number): number => 44 + v * (w - 54);
  const y = (v: number): number => h - 42 - v * (h - 54);
  const pts = Array.from({ length: 81 }, (_, i) => 0.2 + i * 0.01);
  return (
    <figure>
      <Axes w={w} h={h} label="Words caught against the index for three ages" x={[0.2, 0.4, 0.6, 0.8, 1].map((v) => [x(v), v.toFixed(1)])} y={[0, 0.25, 0.5, 0.75, 1].map((v) => [y(v), String(v * 100)])} xl="Speech transmission index" yl="Words caught per 100">
        <line x1={x(0.6)} x2={x(0.6)} y1={y(0)} y2={y(1)} className="grid diag" />
        {AGES.map((a, k) => (
          <g key={a}>
            <path className={`step s${k}`} d={pts.map((s, i) => `${i ? 'L' : 'M'}${x(s).toFixed(1)} ${y(wordsCaught(s, a)).toFixed(1)}`).join('')} />
            <path className={`step s${k}`} d={`M${x(0.66)} ${y(0.24 - k * 0.09)}H${x(0.74)}`} />
            <text x={x(0.76)} y={y(0.24 - k * 0.09) + 4}>{AGE_LABEL[a]}</text>
          </g>
        ))}
      </Axes>
      <figcaption>Younger children need a better signal for the same words. The dashed line is 0.60, the level called "good" and used here as earshot.</figcaption>
    </figure>
  );
}

function ModulationFigure(): ReactElement {
  const room = useRoom((s) => s.room);
  const data = useMemo(() => {
    const scene = buildScene(room);
    const s = scene.seats[scene.seats.length - 1] ?? { x: room.L * 0.8, y: room.W / 2 };
    const a = arrive(images(geometryOf(scene), s.x, s.y), scene);
    return { m: Array.from({ length: NF }, (_, f) => a.mtf[3 * NF + f]), T: scene.T[3] };
  }, [room]);
  const w = 460;
  const h = 260;
  const x = (f: number): number => 44 + (Math.log2(f / 0.63) / Math.log2(12.5 / 0.63)) * (w - 56);
  const y = (v: number): number => h - 42 - v * (h - 54);
  const pure = (f: number): number => 1 / Math.hypot(1, (2 * Math.PI * f * data.T) / DECAY_60);
  return (
    <figure>
      <Axes w={w} h={h} label="Modulation left in the last row at 1 kilohertz" x={[0.63, 1.25, 2.5, 5, 10].map((v) => [x(v), String(v)])} y={[0, 0.5, 1].map((v) => [y(v), String(v)])} xl="Modulation frequency, Hz" yl="Modulation left">
        <path className="step faint" d={MODULATION.map((f, i) => `${i ? 'L' : 'M'}${x(f).toFixed(1)} ${y(pure(f)).toFixed(1)}`).join('')} />
        <path className="step" d={data.m.map((v, i) => `${i ? 'L' : 'M'}${x(MODULATION[i]).toFixed(1)} ${y(v).toFixed(1)}`).join('')} />
        {data.m.map((v, i) => <circle key={i} cx={x(MODULATION[i])} cy={y(v)} r="3" className="mark-dot" />)}
      </Axes>
      <figcaption>Your room, last seat, 1 kHz, before noise. Syllables come about four times a second, so the middle of this curve is speech. The faint line is a room with echo only; early reflections lift the real one above it.</figcaption>
    </figure>
  );
}

const SECTIONS = [
  ['meaning', 'What the numbers mean'], ['room', 'From the room to one ear'], ['index', 'The index'], ['listeners', 'Who is listening'],
  ['words', 'Which words go'], ['sound', 'The sound you hear'], ['search', 'Choosing the fixes'], ['blame', 'Sharing the blame'],
  ['measure', 'Measuring a real room'], ['check', 'The class check'], ['live', 'The live wall'], ['test', 'The listening test'], ['school', 'Splitting one budget'], ['rota', 'The seating rota'], ['tested', 'How it was checked'], ['limits', 'What it leaves out'],
  ['build', 'How it is built'], ['sources', 'Sources and credits'],
] as const;

export default function Notes(): ReactElement {
  const [at, setAt] = useState<string>('meaning');
  useEffect(() => {
    const o = new IntersectionObserver((es) => es.forEach((e) => e.isIntersecting && setAt(e.target.id)), { rootMargin: '-15% 0px -75% 0px' });
    document.querySelectorAll('.notes section[id]').forEach((s) => o.observe(s));
    return () => o.disconnect();
  }, []);
  const jump = (id: string): void => document.getElementById(id)?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });

  return (
    <div className="page notes-page">
      <TopBar />
      <div className="notes-grid">
        <nav className="toc" aria-label="Contents">
          <ul>{SECTIONS.map(([id, t]) => <li key={id}><button type="button" className={at === id ? 'on' : ''} onClick={() => jump(id)}>{t}</button></li>)}</ul>
        </nav>
        <main id="main" className="notes">
          <h1>Notes &amp; Proofs</h1>

          <section id="meaning">
            <h2>What the numbers mean</h2>
            <p><strong>Words caught per 100</strong> is how many single words a listener would recognise if nothing else in the sentence helped. In a real lesson, context fills some gaps. It fills fewer for a young child, a new speaker of the language, or anyone meeting the topic for the first time, and those are the people a lesson is for.</p>
            <p><strong>In earshot</strong> means the speech transmission index at that seat is at least 0.60 for whoever sits there. The international standard calls that "good".</p>
          </section>

          <section id="room">
            <h2>From the room to one ear</h2>
            <p>Each wall is treated as a mirror. The voice then reaches an ear along straight lines from the teacher and from every mirror image of the teacher (the image source method, Allen and Berkley 1979). An image that has bounced <i>n</i> times off a wall with absorption α keeps (1 − α)<sup><i>n</i></sup> of its energy. The app adds up every image that arrives within 50 ms of the first sound, in seven octave bands, with the teacher facing the class.</p>
            <p>After 50 ms there are thousands of images and the sound is the same from all sides. From there the energy is taken as a smooth decay:</p>
            <F label="Late energy density equals 16 pi over Q zero A, times e to the minus 13.8 t over T">{`<mrow><msub><mi>E</mi><mtext>late</mtext></msub><mo>=</mo><mfrac><mrow><mn>16</mn><mi>π</mi></mrow><mrow><msub><mi>Q</mi><mn>0</mn></msub><mi>A</mi></mrow></mfrac><msup><mi>e</mi><mrow><mo>−</mo><mn>13.8</mn><mspace width="0.1em"/><mi>t</mi><mo>/</mo><mi>T</mi></mrow></msup></mrow>`}</F>
            <p><strong>Why the two halves meet without a jump.</strong> Images fill space evenly, one per room volume <i>V</i>, so 4π<i>c</i>³<i>t</i>²/<i>V</i> of them arrive per second at time <i>t</i>. Each carries 1/(<i>Q</i><sub>0</sub><i>c</i>²<i>t</i>²) on average over directions. The product, 4π<i>c</i>/(<i>Q</i><sub>0</sub><i>V</i>), does not depend on <i>t</i>. A steady decay starting at 16π/(<i>Q</i><sub>0</sub><i>A</i>) with <i>A</i> = 55.3 <i>V</i>/(<i>cT</i>) has exactly that density. A test checks the image count against this formula.</p>
            <p>The reverberation time <i>T</i> uses the Arau-Puchades formula, because classrooms put most of their absorption on one surface, the seated class, and the simpler formulas assume it is spread evenly. When all surfaces are alike it reduces to Eyring's, which is also tested.</p>
          </section>

          <section id="index">
            <h2>The index</h2>
            <p>Speech is a carrier whose loudness rises and falls a few times a second. Echo fills the dips and noise raises the floor. The speech transmission index (IEC 60268-16) measures how much of that rise and fall survives, for 14 speeds of change in seven bands:</p>
            <F label="m of F equals the magnitude of the energy spectrum over total energy, times speech over speech plus noise">{`<mrow><mi>m</mi><mo stretchy="false">(</mo><mi>F</mi><mo stretchy="false">)</mo><mo>=</mo><mfrac><mrow><mo>|</mo><msubsup><mo>∫</mo><mn>0</mn><mi>∞</mi></msubsup><msup><mi>h</mi><mn>2</mn></msup><mo stretchy="false">(</mo><mi>t</mi><mo stretchy="false">)</mo><mspace width="0.1em"/><msup><mi>e</mi><mrow><mo>−</mo><mn>2</mn><mi>π</mi><mi>i</mi><mi>F</mi><mi>t</mi></mrow></msup><mi>d</mi><mi>t</mi><mo>|</mo></mrow><mrow><msubsup><mo>∫</mo><mn>0</mn><mi>∞</mi></msubsup><msup><mi>h</mi><mn>2</mn></msup><mo stretchy="false">(</mo><mi>t</mi><mo stretchy="false">)</mo><mspace width="0.1em"/><mi>d</mi><mi>t</mi></mrow></mfrac><mo>·</mo><mfrac><mi>S</mi><mrow><mi>S</mi><mo>+</mo><mi>N</mi></mrow></mfrac></mrow>`}</F>
            <p>The tail has a closed form, so nothing is sampled. With τ = <i>T</i>/13.8, a decay that starts at <i>t</i><sub>0</sub> contributes</p>
            <F label="integral from t zero of e to the minus t over tau times e to the minus i omega t equals tau e to the minus i omega t zero over one plus i omega tau, scaled by the energy at t zero">{`<mrow><msubsup><mo>∫</mo><msub><mi>t</mi><mn>0</mn></msub><mi>∞</mi></msubsup><msup><mi>e</mi><mrow><mo>−</mo><mo stretchy="false">(</mo><mi>t</mi><mo>−</mo><msub><mi>t</mi><mn>0</mn></msub><mo stretchy="false">)</mo><mo>/</mo><mi>τ</mi></mrow></msup><msup><mi>e</mi><mrow><mo>−</mo><mi>i</mi><mi>ω</mi><mi>t</mi></mrow></msup><mi>d</mi><mi>t</mi><mo>=</mo><mfrac><mrow><mi>τ</mi><mspace width="0.1em"/><msup><mi>e</mi><mrow><mo>−</mo><mi>i</mi><mi>ω</mi><msub><mi>t</mi><mn>0</mn></msub></mrow></msup></mrow><mrow><mn>1</mn><mo>+</mo><mi>i</mi><mi>ω</mi><mi>τ</mi></mrow></mfrac></mrow>`}</F>
            <p>Hearing thresholds, masking from the band below, and the band weights follow the standard's tables for male speech.</p>
            <ModulationFigure />
          </section>

          <section id="listeners">
            <h2>Who is listening</h2>
            <p>For children the link from index to words comes from rhyme tests in three Italian primary schools (Astolfi, Bottalico and Barbato 2012): score = 24.5 ln STI + 99.9 for ages 7 to 8, and 16.8 ln STI + 99.4 for ages 8 to 11. Those tests offered two answers, so blind guessing scores 50. The app removes the luck by doubling the excess over 50. From age 12 it uses the common relation for lost consonants, 170.54 e<sup>−5.419 STI</sup> percent, which is widely quoted but whose origin was never published. A younger group is never allowed to beat an older one.</p>
            <CurveFigure />
            <p>Two annexes of the standard list the index that second-language listeners and people with hearing loss need to understand as well as others do. The app reads those tables backwards. For a fluent second-language listener, 0.68 feels like 0.60. For someone still learning, it takes 0.86, which almost no classroom reaches. That is why one seat may stay out of earshot whatever you buy. It is an argument for writing things down as well as saying them.</p>
            <p>Applying the adult annexes on top of the children's curves is this app's own step. Treat those seats as a direction, not a measurement.</p>
          </section>

          <section id="words">
            <h2>Which words go</h2>
            <p>The big sentence is not decoration. Each recorded line is split into 10 ms frames and seven bands. A frame helps its own word if it arrives within 50 ms. After that it becomes echo and falls on the words that follow. For each word the app compares what arrives in time with noise plus leftover echo, then shifts all words together so that their average equals the seat's index. The standard sets the score. The recording only decides which words pay.</p>
            <p>Inside a word, letters fade in the order that speech sounds are lost: unvoiced consonants (s, f, t, k, p, h) first, then voiced ones, then l, m, n, r, w and y, and vowels last. Vowels are louder and lower. The fading of single letters is an illustration of that order, not a prediction per sound.</p>
            <p>"One student" draws one random number per word from a fixed seed. Move the same student and the same luck applies, so a word lost at the front is also lost at the back.</p>
          </section>

          <section id="sound">
            <h2>The sound you hear</h2>
            <p>Lines come in English, Spanish, French and Portuguese, or in your own voice. In the last three languages the word timings are estimated from pauses and word length. The recording is convolved with a two-ear impulse response built for the ear's exact position. Early images arrive with their true delay and direction, including the small time and level difference between ears. The tail is noise in seven bands, each decaying at its own rate with the energy given above. Room noise is added at its predicted level relative to the voice. Headphones are best.</p>
          </section>

          <section id="search">
            <h2>Choosing the fixes</h2>
            <p>There are at most twelve fixes, so the app scores every combination instead of guessing a good one. With <i>k</i> usable fixes that is 2<sup><i>k</i></sup> rooms, up to 3,072 once the two ceiling options are kept apart. Echo and geometry depend on only a few of the fixes, so they are solved once per acoustic state and reused.</p>
            <p><strong>Claim.</strong> For any budget, the option shown is the best one the model knows.</p>
            <p><strong>Proof.</strong> Order options by seats in earshot, then words, with a difference under 0.4 words counted as a tie. Sort all of them by price and keep an option only if it beats everything cheaper. Take any budget <i>B</i> and let <i>x</i> be the best option costing at most <i>B</i>. If <i>x</i> was kept, it is shown. If not, something no dearer was at least as good up to a tie, so the option shown is as good. Nothing was skipped, because every combination was scored. ∎</p>
            <p>Greedy picking would fail here. An amplifier alone does little in an echoing room and a lot in a treated one, so the value of a fix depends on the others.</p>
            <p><strong>Swapping seats</strong> is an assignment problem: give <i>n</i> students <i>n</i> seats to maximise the total. The Hungarian algorithm solves it exactly in <i>n</i>³ steps. It keeps a number for each student and seat whose sum is never below the value of any pair. When every chosen pair meets its sum exactly, no other seating can do better, because its total is bounded by the same sums. A test compares it with brute force on 60 random tables.</p>
          </section>

          <section id="blame">
            <h2>Sharing the blame</h2>
            <p>Noise, echo and distance make each other worse, so removing them one at a time gives answers that do not add up. The app uses the Shapley value: remove the three causes in all six orders, and average what each removal saves. Along any order the savings add up from today's score to a perfect one, so the averages do too.</p>
          </section>

          <section id="measure">
            <h2>Measuring a real room</h2>
            <p><strong>Clap.</strong> Each band is squared and summed backwards from the point where it meets the noise (Schroeder 1965). The slope from −5 dB down gives the reverberation time, as in ISO 3382-2. The app then scales the absorption of your walls, floor and ceiling, band by band, until the model rings equally long. Reverberation always falls as absorption rises, so halving the interval always closes in on the one answer.</p>
            <p><strong>Voice against noise.</strong> A phone does not know its own sensitivity, so its decibels are off by some unknown <i>G</i>. The app never uses one recording alone. It takes the voice level minus the quiet level, and (<i>S</i> + <i>G</i>) − (<i>N</i> + <i>G</i>) = <i>S</i> − <i>N</i>. Phones that change their gain between the two recordings break this, so the app asks the browser to turn that off.</p>
          </section>

          <section id="check">
            <h2>The class check</h2>
            <p>Every student hears the same word and picks from six that differ in one consonant, in the manner of the Modified Rhyme Test. With a one in six chance of a lucky guess, a raw rate <i>r</i> becomes (<i>r</i> − 1/6)/(1 − 1/6).</p>
            <p>Twelve words are few. A seat's score therefore starts from the model's prediction, counted as eight answers, and is pulled towards the twelve real ones. For the whole room the app looks for the one change in noise level that makes all answers most likely, and offers to keep it.</p>
            <p>No names are asked for. A phone sends a random id, a seat and its choices, straight to the teacher's browser. Nothing is stored anywhere else.</p>
          </section>

          <section id="live">
            <h2>The live wall</h2>
            <p>The microphone first listens to four quiet seconds. From then on only the rise above that level counts, so the phone's or laptop's own sensitivity cancels out, as it does in the two-recording test.</p>
            <p>The teacher's voice must not count as noise. Speech has gaps between syllables, so the wall uses the quietest tenth of the last three seconds. That follows the hum of the class and slides under a single talker. The rise is added to the room's own noise with the spectrum of voices, and every seat is worked out again eight times a second. Echo does not depend on noise, so it is computed once.</p>
          </section>

          <section id="test">
            <h2>The listening test</h2>
            <p>Eighteen words are shared out in random order between the front row, the back row, and the back row after the changes. You are not told which is which, and there is no second go at a word. All the words were recorded by one voice at one loudness, and only the room differs.</p>
            <p>Six words per place is a taste. If two seats differ by one word, that is chance. The table below your result shows what the model expects of other listeners in the same seat, and that is the real point: an adult with headphones can cope in a room where a seven-year-old cannot.</p>
          </section>

          <section id="school">
            <h2>Splitting one budget</h2>
            <p>Each room already has a price curve: the cheapest way to each better result. The school page picks one step from every curve so that the total stays within the budget and the most students can hear. It adds rooms one at a time and, after each, throws away any total that something cheaper matches or beats.</p>
            <p><strong>Claim.</strong> No useful total is ever thrown away.</p>
            <p><strong>Proof.</strong> Say total <i>A</i> costs no more than <i>B</i> and is at least as good: more seats in earshot, or the same seats and at least as many words. Finish <i>B</i> with any choice <i>C</i> in the rooms still to come. <i>A</i> with the same <i>C</i> costs no more, and adding the same seats and words to both sides cannot change which is better. So whatever <i>B</i> could have become, <i>A</i> becomes something as good for no more money. ∎</p>
          </section>

          <section id="rota">
            <h2>The seating rota</h2>
            <p>Every week is an exact assignment of students to seats. A student who has caught fewer words so far than the average gets a larger weight, so the clearer seats go to whoever is behind. Going back to a seat you have had before costs a little. In the sample room this shrinks the gap between the luckiest and unluckiest typical student from about nine words in a hundred to under one, and the class average does not move, because the same seats are filled every week.</p>
            <p>Each week is the best possible for its weights. The whole term together is a very good plan, not a proven best one.</p>
          </section>

          <section id="tested">
            <h2>How it was checked</h2>
            <p>The same rooms were run through {cross.tool}, an open simulator that traces 60,000 rays per room and shares no code or formulas with this app. Both used a talker that is equally loud in all directions and no noise.</p>
            <CrossFigure />
            <p>The rest is covered by automatic tests: closed forms for the index and the decay, image positions and density, recovery of known decay times from synthetic claps, brute-force checks of the seat swap, and every option on the price curve scored again from scratch.</p>
            <p>It has <strong>not</strong> been compared with measurements in real classrooms. The clap test and the class check exist so that you can do that in yours.</p>
          </section>

          <section id="limits">
            <h2>What it leaves out</h2>
            <ul>
              <li>Rooms are boxes. No alcoves, sloped ceilings or open sides.</li>
              <li>Furniture and heads absorb sound but do not cast shadows.</li>
              <li>Noise is steady. A single dropped chair at the wrong moment is worse than its average.</li>
              <li>Material values are typical ones. Real plaster varies, which is what the clap test is for.</li>
              <li>The effect of felt pads (10 dB off chair noise), a slower fan (8 dB) and a sealed door (8 dB) are round assumptions, not measurements.</li>
              <li>Prices are starting guesses. Type in your own.</li>
              <li>Egg boxes are missing on purpose. Tests give paper ones some absorption, but bare cardboard on a classroom wall is a fire risk.</li>
              <li>It is not a hearing test. A student who struggles in a good seat should see someone qualified.</li>
            </ul>
          </section>

          <section id="build">
            <h2>How it is built</h2>
            <p>A static site with no server and no accounts. The engine is plain TypeScript with no dependencies on the page, and runs in web workers so that dragging stays smooth. Every room, link, file and network message is checked against a schema before it is used. Rooms live in your browser. A shared link carries the whole room in the part of the address that is never sent to a server.</p>
            <p>The 3D room is drawn with WebGL. The curtains, cork, rug, panels and open windows are the ones in your plan, the sun comes in where the windows are, and the rings that spread from the teacher are the same mirror images that the acoustics use, slowed down about forty times. When you turn your head in the seat view, the two-ear sound is worked out again for the new direction.</p>
            <p>The class check connects phones to the teacher's browser with WebRTC. A public broker introduces them and then steps aside. If it cannot be reached, paper and rehearsal still work, and after the first visit the rest of the app opens with no network at all.</p>
            <p>The file NOTES.md in the source lists what a school-wide version would add: accounts, stored checks, access rules and indexes.</p>
          </section>

          <section id="sources">
            <h2>Sources and credits</h2>
            <ul className="refs">
              <li>IEC 60268-16, <i>Objective rating of speech intelligibility by speech transmission index</i>, with annexes H and I on second-language and hearing-impaired listeners.</li>
              <li><a href="https://doi.org/10.1121/1.3662060" rel="noreferrer">Astolfi, Bottalico and Barbato (2012)</a>, intelligibility tests in primary school classrooms, J. Acoust. Soc. Am. 131, 247.</li>
              <li><a href="https://doi.org/10.1121/1.2839285" rel="noreferrer">Bradley and Sato (2008)</a>, tests in 41 classrooms. They found that 15 dB of speech over noise is not enough for the youngest children.</li>
              <li>Tardini, Fratoni and D'Orazio (2025), a survey of classroom acoustics standards in over 50 countries, for the 0.6 to 0.7 s target.</li>
              <li>Allen and Berkley (1979), image method for small rooms. Arau-Puchades (1988), reverberation with uneven absorption. Schroeder (1965), backward integration.</li>
              <li>House, Williams, Hecker and Kryter (1965), the rhyme test this check is modelled on.</li>
              <li>Absorption values from the open tables in <a href="https://pyroomacoustics.readthedocs.io" rel="noreferrer">pyroomacoustics</a>, after Vorländer, <i>Auralization</i> (2008). Cork from the Datakustik tables.</li>
              <li><a href="https://web.fe.up.pt/~carvalho/IN2015.pdf" rel="noreferrer">Carvalho and Vieira (2015)</a>, measured absorption of egg boxes.</li>
              <li>Voices: the open Kokoro-82M speech model (Apache 2.0), a synthetic voice. Word timings: PocketSphinx (BSD).</li>
              <li>Typefaces: Besley and Libre Franklin (SIL Open Font License). Code: React, Zod, Zustand, Three.js, PeerJS and uqr (MIT).</li>
            </ul>
          </section>
        </main>
      </div>
      <Footer />
    </div>
  );
}
