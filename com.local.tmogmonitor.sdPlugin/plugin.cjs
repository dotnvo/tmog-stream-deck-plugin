'use strict';

const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { createInterface } = require('node:readline');
const { appendFileSync } = require('node:fs');

const shell = path.join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
const kinds = {
    cpu: { label: 'CPU', view: 'CPU', samples: [] },
    memory: { label: 'RAM', view: 'Memory', samples: [] },
    gpu: { label: 'GPU', view: 'GPU', samples: [], file: 'Measure-Gpu.ps1', parse: parsePercent },
    network: { label: 'NET', view: 'Network', samples: [], file: 'Measure-Network.ps1', parse: parseRates },
    disk: { label: 'DISK', view: 'Disk', samples: [], file: 'Measure-Disk.ps1', parse: parsePercent }
};
const actions = new Map();
const workers = new Map();
const socket = new WebSocket('ws://127.0.0.1:' + argument('-port'));
let previousCpu = cpuCounters();

function argument(name) {
    return process.argv[process.argv.indexOf(name) + 1];
}

function log(message) {
    try { appendFileSync(path.join(__dirname, 'tmog-monitor.log'), new Date().toISOString() + ' ' + message + '\n'); }
    catch {}
}

function powershell(file, args = []) {
    return spawn(shell, ['-NoProfile', '-NonInteractive', '-File', path.join(__dirname, file), ...args],
        { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
}

function parsePercent(line) {
    return /^\d+(\.\d+)?$/.test(line) ? Math.min(100, Number(line)) : null;
}

function parseRates(line) {
    if (!/^\d+,\d+$/.test(line)) return null;
    const [received, sent] = line.split(',').map(Number);
    return { received, sent };
}

function startWorker(kind) {
    if (!kind.file || workers.has(kind)) return;
    const worker = powershell(kind.file);
    workers.set(kind, worker);
    worker.on('error', error => log(error.message));
    worker.stderr.resume();
    createInterface({ input: worker.stdout }).on('line', line => {
        const sample = kind.parse(line);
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
        for (const kind of new Set(actions.values())) startWorker(kind);
    }
    const cpu = cpuCounters();
    const elapsed = cpu.total - previousCpu.total;
    const values = {
        cpu: elapsed > 0 ? 100 * (1 - (cpu.idle - previousCpu.idle) / elapsed) : null,
        memory: 100 * (1 - os.freemem() / os.totalmem())
    };
    previousCpu = cpu;
    for (const [key, kind] of Object.entries(kinds)) {
        const sample = kind.file
            ? (Date.now() - kind.updated < 7500 ? kind.value : null)
            : values[key];
        kind.samples.push(sample);
        if (kind.samples.length > 30) kind.samples.shift();
    }
    for (const [context, kind] of actions) draw(context, kind);
}

function draw(context, kind) {
    if (kind === kinds.network) {
        sendImage(context, networkImage(kind.samples));
        return;
    }
    const latest = kind.samples.at(-1);
    const color = latest == null ? '#8ea2b5' : latest >= 80 ? '#ff6961' : latest >= 50 ? '#ffd166' : '#55e5ad';
    const points = kind.samples.map((value, index) => {
        const x = 7 + (30 - kind.samples.length + index) * 2;
        const level = value == null ? 0 : Math.max(0, Math.min(100, value));
        return [x, 65 - (level / 100) * 28].join(',');
    }).join(' ');
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="72" height="72" viewBox="0 0 72 72">' +
        '<rect width="72" height="72" fill="#101a27"/>' +
        '<line x1="7" y1="65" x2="65" y2="65" stroke="#354351"/>' +
        (points ? '<polygon points="7,65 ' + points + ' 65,65" fill="' + color + '" opacity=".18"/>' +
            '<polyline points="' + points + '" fill="none" stroke="' + color + '" stroke-width="1.6"/>' : '') +
        '<text x="36" y="13" text-anchor="middle" fill="#d7e1ed" font-family="Arial" font-size="10" font-weight="bold">' + kind.label + '</text>' +
        '<text x="36" y="32" text-anchor="middle" fill="' + color + '" font-family="Arial" font-size="18" font-weight="bold">' +
        (latest == null ? '–' : Math.round(latest) + '%') + '</text></svg>';
    sendImage(context, svg);
}

function formatRate(value) {
    if (value == null) return '—';
    for (const [unit, scale] of [['GB/s', 1e9], ['MB/s', 1e6], ['KB/s', 1e3]]) {
        if (value >= scale) return (value / scale).toFixed(value >= scale * 10 ? 0 : 1) + ' ' + unit;
    }
    return Math.round(value) + ' B/s';
}

function networkImage(samples) {
    const latest = samples.at(-1);
    const peak = Math.max(1000, ...samples.flatMap(sample => sample ? [sample.received, sample.sent] : []));
    const line = (key, color) => {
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

function sendImage(context, svg) {
    if (socket.readyState === WebSocket.OPEN) {
        socket.send(JSON.stringify({ event: 'setImage', context,
            payload: { image: 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64'), target: 0 } }));
    }
}

socket.addEventListener('open', () => {
    socket.send(JSON.stringify({ event: argument('-registerEvent'), uuid: argument('-pluginUUID') }));
    log('Connected to Stream Deck');
});
socket.addEventListener('error', () => log('Stream Deck connection failed'));
socket.addEventListener('message', ({ data }) => {
    const event = JSON.parse(data);
    const kind = kinds[event.action?.split('.').at(-1)];
    if (!kind) return;
    if (event.event === 'willAppear') {
        actions.set(event.context, kind);
        startWorker(kind);
        draw(event.context, kind);
    }
    if (event.event === 'willDisappear') {
        actions.delete(event.context);
        if (workers.has(kind) && ![...actions.values()].includes(kind)) {
            workers.get(kind).kill();
            workers.delete(kind);
        }
    }
    if (event.event === 'keyDown') {
        const child = powershell('Open-TmogPerformance.ps1', ['-View', kind.view]);
        let alerted = false;
        const showFailure = message => {
            if (alerted) return;
            alerted = true;
            log(message);
            if (actions.has(event.context) && socket.readyState === WebSocket.OPEN) {
                socket.send(JSON.stringify({ event: 'showAlert', context: event.context }));
            }
        };
        child.stdout.resume();
        child.stderr.resume();
        child.on('error', error => showFailure(error.message));
        child.on('close', code => {
            if (code !== 0) showFailure('TMOG navigation exit code ' + code + ' for ' + kind.view);
        });
    }
});
let timerCycle = 0;
const timer = setInterval(() => { if (actions.size) update(); }, 2000);
socket.addEventListener('close', () => {
    clearInterval(timer);
    for (const worker of workers.values()) worker.kill();
});
