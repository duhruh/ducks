import child_process from 'child_process';

import util from 'util';

const exec = util.promisify(child_process.exec);

const node = process.execPath;

export default function launcher(tool, args, {stdout, stderr, close}){
    const proc = child_process.spawn(node, [
        tool,
       ...args,
    ]);
    proc.stdout.on('data', stdout);
    proc.stderr.on('data', stderr);
    proc.on('close', close);
}

export const getCommandOutput = async (tool, args)  =>  {
    return await exec([node, tool, ...args].join(' '));    
};