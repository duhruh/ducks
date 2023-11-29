import waitOn  from 'wait-on';
import chalk from 'chalk';
// import child_process from 'child_process';
import launcher from './launcher.mjs';

const reactScripts = "node_modules/react-scripts/bin/react-scripts.js"
const electron = "node_modules/electron/cli.js"
// const node = process.execPath;



const log = (tag,color) => msg => {
    msg.toString().split(/\r?\n/).forEach((s) => {
        console.log(color(`[${tag}] `) + s)
    })
}

const emsg = `
Starting Electron development ⚛️ ...

    Docs: https://www.electronjs.org/docs/latest
`
const reactUrl = "http://127.0.0.1:3000";

try {
    startReact() 
    startElectron()
}catch(e){
    console.error("got error: ", e)
}

async function startReact(){
    const reactLogger = log("react", chalk.red);
    launcher(reactScripts,  ["start"], {
        stderr: reactLogger,
        stdout: reactLogger,
        close: reactLogger,
    })
    // const reactProc = child_process.spawn(node, [
    //     reactScripts,
    //     "start",
    // ]);
    
    // reactProc.stdout.on('data', reactLogger);
    // reactProc.stderr.on('data', reactLogger);
    // reactProc.on('close', reactLogger);
}


async function startElectron() {
    const electronLogger = log("electron", chalk.blue);


    electronLogger(`Waiting for React app to become available at ${reactUrl}.`)
     await waitOn({
        resources: [reactUrl],
    });
    electronLogger(`React app is now available!`)
    electronLogger(emsg)

    launcher(electron,  ["."], {
        stderr: electronLogger,
        stdout: electronLogger,
        close: electronLogger,
    })

    // const electronProc = child_process.spawn(node, [
    //     electron,
    //     ".",
    // ]);
    
    // electronProc.stdout.on('data', electronLogger);
    // electronProc.stderr.on('data', electronLogger);
    // electronProc.on('close', electronLogger);
}

