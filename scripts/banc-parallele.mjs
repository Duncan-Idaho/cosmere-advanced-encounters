// Banc e2e en deux moitiés jouées en même temps, chacune sur sa place du service de bancs (`--shard`) : deux fois plus
// vite, mais les deux places du poste sont prises pendant ce temps. Arguments en plus : passés à Playwright.
//   node scripts/banc-parallele.mjs [--config playwright.cards.config.ts] [--grep …]
import { spawn } from 'node:child_process';

const PARTS = 2;
const extra = process.argv.slice(2);
const run = (index) =>
    new Promise((resolve) => {
        const child = spawn('npx', ['playwright', 'test', `--shard=${index}/${PARTS}`, '--output', `test-results/moitie-${index}`, ...extra], {
            shell: true,
            stdio: ['ignore', 'pipe', 'pipe'],
        });
        const prefix = `[${index}/${PARTS}] `;
        const relay = (stream, out) => {
            let rest = '';
            stream.on('data', (chunk) => {
                const lines = (rest + chunk).split('\n');
                rest = lines.pop();
                for (const line of lines) out.write(prefix + line + '\n');
            });
            stream.on('end', () => rest && out.write(prefix + rest + '\n'));
        };
        relay(child.stdout, process.stdout);
        relay(child.stderr, process.stderr);
        child.on('exit', (code) => resolve(code ?? 1));
    });

const codes = await Promise.all(Array.from({ length: PARTS }, (_, i) => run(i + 1)));
process.exit(codes.some((code) => code !== 0) ? 1 : 0);
