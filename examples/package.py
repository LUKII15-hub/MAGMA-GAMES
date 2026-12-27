from pathlib import Path
import zipfile
base=Path(__file__).parent
for filename in ("orbit-run.html","magma-match.html"):
    output=base/(Path(filename).stem+".zip")
    with zipfile.ZipFile(output,"w",compression=zipfile.ZIP_DEFLATED) as z:
        z.write(base/filename,"index.html")
    print(output.name)
