import { drawUpright, openVideoSource, type VideoSource } from '@reffect/engine/host';
import { displaySize } from '@reffect/engine/media';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const out = $<HTMLPreElement>('out');
const run = $<HTMLButtonElement>('run');
const view = $<HTMLCanvasElement>('view');
const scrub = $<HTMLInputElement>('scrub');
const lines: string[] = [];
const log = (s = '') => { lines.push(s); out.textContent = lines.join('\n'); };
const ms = (n: number) => `${n.toFixed(1)} ms`;

let file: File | null = null;
let source: VideoSource | null = null;

$<HTMLInputElement>('file').onchange = (e) => {
  file = (e.target as HTMLInputElement).files?.[0] ?? null;
  run.disabled = !file;
  if (file) out.textContent = `${file.name} (${(file.size / 1048576).toFixed(1)} MB)`;
};

async function draw(timeUs: number) {
  if (!source) return;
  const frame = await source.frames.getFrame(timeUs); // borrowed: draw now, never close
  const ctx = view.getContext('2d')!;
  drawUpright(ctx, frame, view.width, view.height, source.info.rotation);
  $('time').textContent = `${(timeUs / 1e6).toFixed(2)} s`;
}

let pending = false;
scrub.oninput = () => {
  if (pending) return; // drop scrub events while a frame is still being fetched
  pending = true;
  void draw(Number(scrub.value)).finally(() => { pending = false; });
};

run.onclick = async () => {
  if (!file) return;
  lines.length = 0; run.disabled = true; source?.dispose(); source = null; $('strip').innerHTML = '';
  try {
    const t0 = performance.now();
    const opened = await openVideoSource(await file.arrayBuffer());
    if (!opened.ok) { log(`Cannot open: [${opened.error.code}] ${opened.error.message}`); return; }
    source = opened.value;
    const { info } = source;
    const shown = displaySize(info);
    log(`open + demux + support check: ${ms(performance.now() - t0)}`);
    log(`codec ${info.codec}`);
    log(`coded ${info.width}x${info.height}, rotation ${info.rotation}, shown ${shown.width}x${shown.height}`);
    log(`duration ${(info.durationUs / 1e6).toFixed(2)} s, ${info.sampleCount} frames, ~${(info.sampleCount / (info.durationUs / 1e6)).toFixed(1)} fps`);
    view.height = Math.round((view.width * shown.height) / shown.width);

    // 1) random access: 20 seeks to random times
    const times = Array.from({ length: 20 }, () => Math.floor(Math.random() * info.durationUs));
    const seekTimes: number[] = [];
    for (const t of times) { const s = performance.now(); await source.frames.getFrame(t); seekTimes.push(performance.now() - s); }
    seekTimes.sort((a, b) => a - b);
    log('');
    log(`random seek (20): median ${ms(seekTimes[10]!)}, worst ${ms(seekTimes[19]!)}`);
    log(`  decode runs ${source.frames.stats.decodeRuns}, samples fed ${source.frames.stats.samplesFed}`);

    // 2) sequential decode throughput (what export and playback will use)
    const s2 = performance.now();
    let n = 0;
    for await (const f of source.stream()) { n++; f.close(); }
    const sec = (performance.now() - s2) / 1000;
    log(`sequential decode: ${n} frames in ${sec.toFixed(2)} s = ${(n / sec).toFixed(0)} fps`);

    // 3) thumbnails
    const s3 = performance.now();
    const thumbs = await source.thumbnails({ everyUs: Math.max(1_000_000, Math.floor(info.durationUs / 30)), width: 96 });
    log(`thumbnails: ${thumbs.length} in ${ms(performance.now() - s3)} (${(thumbs.reduce((a, t) => a + t.blob.size, 0) / 1024).toFixed(0)} KB total)`);
    for (const t of thumbs) {
      const img = document.createElement('img');
      img.src = URL.createObjectURL(t.blob);
      $('strip').append(img);
    }

    scrub.min = '0'; scrub.max = String(info.durationUs - 1); scrub.value = '0'; scrub.disabled = false;
    await draw(0);
    log('');
    log('Drag the slider under the picture to scrub.');
  } catch (e) {
    log('ERROR: ' + (e instanceof Error ? e.message : String(e)));
  } finally {
    run.disabled = false;
  }
};
