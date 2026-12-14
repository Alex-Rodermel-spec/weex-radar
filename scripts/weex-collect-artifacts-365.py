"""Read only public archive artifacts from this repo, no credentials in files.
Require exact weekly coverage; no fallback to another exchange or interpolated bars."""
import datetime as dt, json, os, pathlib, subprocess, sys, zipfile, io
DAY=dt.timedelta(days=1)
def gh(*args):
    return subprocess.check_output(["gh","api",*args],timeout=150)
def collect(end, root):
    root=pathlib.Path(root);root.mkdir(parents=True,exist_ok=True)
    repo=os.environ["GITHUB_REPOSITORY"]
    for i in range(11,0,-1):
        a=end-7*i*DAY; b=a+7*DAY; name="WEEX-365-"+a.isoformat()
        result=json.loads(gh(f"repos/{repo}/actions/artifacts?name={name}&per_page=100"))
        candidates=[x for x in result["artifacts"] if x["name"]==name and not x["expired"] and x["size_in_bytes"]<=100_000_000 and x["workflow_run"]["head_branch"]=="main"]
        if not candidates:raise RuntimeError("MISSING_SHARD "+name)
        item=max(candidates,key=lambda x:x["created_at"])
        data=gh(f"repos/{repo}/actions/artifacts/{item['id']}/zip")
        with zipfile.ZipFile(io.BytesIO(data)) as z:
            infos=z.infolist()
            if len(infos)!=32 or sum(x.file_size for x in infos)>180_000_000 or len(set(x.filename for x in infos))!=len(infos):raise RuntimeError("INVALID_ARCHIVE "+name)
            manifest=json.loads(z.read("manifest.json"))
            if manifest["from"]!=a.isoformat()+"T00:00:00Z" or manifest["to"]!=b.isoformat()+"T00:00:00Z":raise RuntimeError("WRONG_DATE "+name)
            symbols=manifest["symbols"]
            if len(symbols)!=31 or any(not s.isalnum() or not s.endswith("USDT") for s in symbols):raise RuntimeError("INVALID_UNIVERSE")
            allowed={"manifest.json",*(s+".json" for s in symbols)}
            if {x.filename for x in infos}!=allowed:raise RuntimeError("INVALID_PATHS")
            dest=root/name;dest.mkdir(exist_ok=True)
            for x in infos:(dest/x.filename).write_bytes(z.read(x))
        print("ARCHIVE_VERIFIED",name,item["id"],flush=True)
if __name__=="__main__":collect(dt.date.fromisoformat(sys.argv[1]),sys.argv[2])
