import streamDeck, { action, SingletonAction } from '@elgato/streamdeck';
import type { KeyDownEvent, WillAppearEvent, WillDisappearEvent } from '@elgato/streamdeck';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { appendFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

type Rates = { received: number; sent: number };
type Sample = number | Rates | null;
type MonitorKey = KeyDownEvent['action'];
type Metric = {
    label: string;
    view: string;
    samples: Sample[];
    file?: string;
    parse?: (line: string) => Sample;
    value?: Sample;
    updated?: number;
};

const pluginDirectory = fileURLToPath(new URL('../', import.meta.url));
const logDirectory = path.join(process.env.LOCALAPPDATA ?? os.tmpdir(), 'dotnvo', 'TMOG Performance');
const shell = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
const kinds: Record<string, Metric> = {
    cpu: { label: 'CPU', view: 'CPU', samples: [] },
    memory: { label: 'RAM', view: 'Memory', samples: [] },
    gpu: { label: 'GPU', view: 'GPU', samples: [], file: 'Measure-Gpu.ps1', parse: parsePercent },
    network: { label: 'NET', view: 'Network', samples: [], file: 'Measure-Network.ps1', parse: parseRates },
    disk: { label: 'DISK', view: 'Disk', samples: [], file: 'Measure-Disk.ps1', parse: parsePercent }
};
const actions = new Map<string, { key: MonitorKey; kind: Metric }>();
const workers = new Map<Metric, ReturnType<typeof powershell>>();
let previousCpu = cpuCounters();

function log(message: string) {
    try {
        mkdirSync(logDirectory, { recursive: true });
        appendFileSync(path.join(logDirectory, 'tmog-monitor.log'), new Date().toISOString() + ' ' + message + '\n');
    } catch {
        streamDeck.logger.info(message);
    }
}

function powershell(file: string, args: string[] = []) {
    return spawn(shell, ['-NoProfile', '-NonInteractive', '-File', path.join(pluginDirectory, file), ...args],
        { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
}

function parsePercent(line: string) {
    return /^\d+(\.\d+)?$/.test(line) ? Math.min(100, Number(line)) : null;
}

function parseRates(line: string) {
    if (!/^\d+,\d+$/.test(line)) return null;
    const [received, sent] = line.split(',').map(Number);
    return { received, sent };
}

function startWorker(kind: Metric) {
    if (!kind.file || !kind.parse || workers.has(kind)) return;
    const parse = kind.parse;
    const worker = powershell(kind.file);
    workers.set(kind, worker);
    worker.on('error', error => log(error.message));
    worker.stderr.resume();
    createInterface({ input: worker.stdout }).on('line', line => {
        const sample = parse(line);
        if (sample === null) return;
        if (!kind.updated) log(kind.view + ' counters are reporting');
        kind.value = sample;
        kind.updated = Date.now();
    });
    worker.on('close', () => {
        if (workers.get(kind) === worker) workers.delete(kind);
    });
}

function cpuCounters() {
    return os.cpus().reduce((sum, cpu) => {
        sum.idle += cpu.times.idle;
        sum.total += Object.values(cpu.times).reduce((total, value) => total + value, 0);
        return sum;
    }, { idle: 0, total: 0 });
}

function update() {
    if (timerCycle++ % 10 === 0) {
        for (const kind of new Set([...actions.values()].map(action => action.kind))) startWorker(kind);
    }
    const cpu = cpuCounters();
    const elapsed = cpu.total - previousCpu.total;
    const values: Record<string, Sample> = {
        cpu: elapsed > 0 ? 100 * (1 - (cpu.idle - previousCpu.idle) / elapsed) : null,
        memory: 100 * (1 - os.freemem() / os.totalmem())
    };
    previousCpu = cpu;
    for (const [key, kind] of Object.entries(kinds)) {
        const sample = kind.file
            ? (kind.updated && Date.now() - kind.updated < 7500 ? kind.value ?? null : null)
            : values[key] ?? null;
        kind.samples.push(sample);
        if (kind.samples.length > 30) kind.samples.shift();
    }
    for (const { key, kind } of actions.values()) draw(key, kind);
}

function draw(key: MonitorKey, kind: Metric) {
    if (kind === kinds.network) {
        sendImage(key, networkImage(kind.samples.map(sample => typeof sample === 'object' ? sample : null)));
        return;
    }
    const latest = kind.samples.at(-1);
    const value = typeof latest === 'number' ? latest : null;
    const color = value == null ? '#8ea2b5' : value >= 80 ? '#ff6961' : value >= 50 ? '#ffd166' : '#55e5ad';
    const points = kind.samples.map((sample, index) => {
        const x = 7 + (30 - kind.samples.length + index) * 2;
        const level = typeof sample === 'number' ? Math.max(0, Math.min(100, sample)) : 0;
        return [x, 65 - (level / 100) * 28].join(',');
    }).join(' ');
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="72" height="72" viewBox="0 0 72 72">' +
        '<rect width="72" height="72" fill="#101a27"/>' +
        '<line x1="7" y1="65" x2="65" y2="65" stroke="#354351"/>' +
        (points ? '<polygon points="7,65 ' + points + ' 65,65" fill="' + color + '" opacity=".18"/>' +
            '<polyline points="' + points + '" fill="none" stroke="' + color + '" stroke-width="1.6"/>' : '') +
        '<text x="36" y="13" text-anchor="middle" fill="#d7e1ed" font-family="Arial" font-size="10" font-weight="bold">' + kind.label + '</text>' +
        '<text x="36" y="32" text-anchor="middle" fill="' + color + '" font-family="Arial" font-size="18" font-weight="bold">' +
        (value == null ? '–' : Math.round(value) + '%') + '</text></svg>';
    sendImage(key, svg);
}

function formatRate(value?: number) {
    if (value == null) return '—';
    for (const [unit, scale] of [['GB/s', 1e9], ['MB/s', 1e6], ['KB/s', 1e3]] as const) {
        if (value >= scale) return (value / scale).toFixed(value >= scale * 10 ? 0 : 1) + ' ' + unit;
    }
    return Math.round(value) + ' B/s';
}

function networkImage(samples: (Rates | null)[]) {
    const latest = samples.at(-1);
    const peak = Math.max(1000, ...samples.flatMap(sample => sample ? [sample.received, sample.sent] : []));
    const line = (key: keyof Rates, color: string) => {
        const points = samples.map((sample, index) => {
            const x = 7 + (30 - samples.length + index) * 2;
            if (!sample) return '';
            const y = 65 - 20 * sample[key] / peak;
            return (index === 0 || !samples[index - 1] ? 'M' : 'L') + x + ',' + y.toFixed(1);
        }).join(' ');
        return '<path d="' + points + '" fill="none" stroke="' + color + '" stroke-width="1.5"/>';
    };
    return '<svg xmlns="http://www.w3.org/2000/svg" width="72" height="72" viewBox="0 0 72 72">' +
        '<rect width="72" height="72" fill="#101a27"/>' +
        '<g font-family="Arial" text-anchor="middle" font-weight="bold">' +
        '<text x="36" y="12" fill="#d7e1ed" font-size="10">NET</text>' +
        '<text x="36" y="25" fill="#55e5ad" font-size="10">RX ' + formatRate(latest?.received) + '</text>' +
        '<text x="36" y="38" fill="#7cb8ff" font-size="10">TX ' + formatRate(latest?.sent) + '</text></g>' +
        '<line x1="7" y1="65" x2="65" y2="65" stroke="#354351"/>' +
        line('received', '#55e5ad') + line('sent', '#7cb8ff') + '</svg>';
}

function sendImage(key: MonitorKey, svg: string) {
    void key.setImage('data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64'))
        .catch(error => log('Could not update the key image: ' + error.message));
}

class PerformanceAction extends SingletonAction {
    constructor(private readonly kind: Metric) {
        super();
    }

    override onWillAppear(event: WillAppearEvent) {
        const key = event.action;
        if (!key.isKey()) return;
        actions.set(key.id, { key, kind: this.kind });
        startWorker(this.kind);
        draw(key, this.kind);
    }

    override onWillDisappear(event: WillDisappearEvent) {
        actions.delete(event.action.id);
        const worker = workers.get(this.kind);
        if (worker && ![...actions.values()].some(action => action.kind === this.kind)) {
            workers.delete(this.kind);
            worker.kill();
        }
    }

    override onKeyDown(event: KeyDownEvent) {
        const child = powershell('Open-TmogPerformance.ps1', ['-View', this.kind.view]);
        let alerted = false;
        const reportFailure = (message: string) => {
            if (alerted) return;
            alerted = true;
            log(message);
            if (actions.has(event.action.id)) {
                void event.action.showAlert().catch(error => log(error.message));
            }
        };
        child.stdout.resume();
        child.stderr.resume();
        child.on('error', error => reportFailure(error.message));
        child.on('close', code => {
            if (code !== 0) reportFailure('TMOG navigation exit code ' + code + ' for ' + this.kind.view);
        });
    }
}

@action({ UUID: 'com.local.tmogmonitor.cpu' })
class CpuAction extends PerformanceAction {
    constructor() { super(kinds.cpu); }
}
@action({ UUID: 'com.local.tmogmonitor.memory' })
class MemoryAction extends PerformanceAction {
    constructor() { super(kinds.memory); }
}
@action({ UUID: 'com.local.tmogmonitor.gpu' })
class GpuAction extends PerformanceAction {
    constructor() { super(kinds.gpu); }
}
@action({ UUID: 'com.local.tmogmonitor.network' })
class NetworkAction extends PerformanceAction {
    constructor() { super(kinds.network); }
}
@action({ UUID: 'com.local.tmogmonitor.disk' })
class DiskAction extends PerformanceAction {
    constructor() { super(kinds.disk); }
}

for (const instance of [new CpuAction(), new MemoryAction(), new GpuAction(), new NetworkAction(), new DiskAction()]) {
    streamDeck.actions.registerAction(instance);
}

let timerCycle = 0;
const timer = setInterval(() => { if (actions.size) update(); }, 2000);
timer.unref();
process.once('exit', () => {
    clearInterval(timer);
    for (const worker of workers.values()) worker.kill();
});
void streamDeck.connect().then(() => log('Connected to Stream Deck via the Elgato SDK'))
    .catch(error => {
        log('Stream Deck connection failed: ' + error.message);
        process.exitCode = 1;
    });
