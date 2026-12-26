import { rollup } from 'rollup';
import commonjs from '@rollup/plugin-commonjs';
import { nodeResolve } from '@rollup/plugin-node-resolve';
import typescript from '@rollup/plugin-typescript';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const bin = 'com.local.tmogmonitor.sdPlugin/bin';

async function licenseNotice(name) {
    for (const filename of ['LICENSE', 'LICENSE.txt', 'LICENSE.md', 'COPYING']) {
        try {
            const license = await readFile(resolve('node_modules', name, filename), 'utf8');
            return `${name}\n\n${license.trim()}`;
        } catch (error) {
            if (error.code !== 'ENOENT') throw error;
        }
    }
    throw new Error(`Missing license text for bundled package ${name}`);
}

const bundle = await rollup({
    input: 'src/plugin.ts',
    plugins: [
        typescript(),
        nodeResolve({ exportConditions: ['node'], preferBuiltins: true }),
        commonjs(),
        {
            name: 'license-notices',
            async generateBundle(_options, output) {
                const packages = new Set();
                for (const chunk of Object.values(output)) {
                    if (chunk.type !== 'chunk') continue;
                    for (const file of Object.keys(chunk.modules)) {
                        const match = file.match(/(?:^|[\\/])node_modules[\\/]((?:@[^\\/]+[\\/])?[^\\/]+)[\\/]/);
                        if (match) packages.add(match[1].replaceAll('\\', '/'));
                    }
                }
                const notices = await Promise.all([...packages].sort().map(licenseNotice));
                this.emitFile({ type: 'asset', fileName: 'THIRD-PARTY-NOTICES.txt', source: notices.join('\n\n') });
            }
        }
    ]
});

try {
    await bundle.write({ file: `${bin}/plugin.mjs`, format: 'esm' });
} finally {
    await bundle.close();
}
