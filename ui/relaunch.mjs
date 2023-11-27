import launcher from "./launcher.mjs";
import chalk from 'chalk';

const tag = process.argv[2]
const tool = process.argv[3];
const args = process.argv.slice(4);

const colors = [
    chalk.red,
    chalk.green,
    chalk.blue,
    chalk.magenta,
    chalk.cyan,
    chalk.white,
];

const color = colors[Math.floor(Math.random() * colors.length)];

const log = (tag,color) => msg => {
    msg.toString().split(/\r?\n/).forEach((s) => {
        console.log(color(`[${tag}] `) + s)
    })
}

const l = log(tag, color)

launcher(tool, args, {
    stderr: l,
    stdout: l,
    close: l,
})