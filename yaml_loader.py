import json, subprocess


def load(path):
    js = "const y=require('js-yaml'),fs=require('fs');process.stdout.write(JSON.stringify(y.load(fs.readFileSync(process.argv[1],'utf8'))))"
    out = subprocess.run(['node', '-e', js, path], capture_output=True, text=True, check=True, cwd='/home/claude')
    return json.loads(out.stdout)
