import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { generateBgaSeed } from '../src/import/bgaSeed.js';

const [input, output, ...extra]=process.argv.slice(2);
if (!input || !output || extra.length) {
    console.error('用法：npm run bga:seed -- <原始日志.json 或 .json.gz> <输出.seed.json>');
    process.exitCode=1;
} else {
    try {
        const source=resolve(input), target=resolve(output);
        if (source.toLowerCase()===target.toLowerCase()) throw new Error('输出不能覆盖原始日志');
        const bytes=readFileSync(source);
        const raw=JSON.parse((source.toLowerCase().endsWith('.gz')?gunzipSync(bytes):bytes).toString('utf8').replace(/^\uFEFF/,''));
        const result=generateBgaSeed(raw);
        mkdirSync(dirname(target),{recursive:true});
        writeFileSync(target,JSON.stringify(result,null,2)+'\n',{flag:'wx'});
        console.log(`对局 ${result.tableId}：已生成并通过 createGame 校验。\n${target}\n仅开局配置，不含行动转换。`);
    } catch (error) {
        console.error(error instanceof Error?error.message:String(error));
        process.exitCode=1;
    }
}
