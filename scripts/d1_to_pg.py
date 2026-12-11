import csv
import io
import sqlite3
import sys


def pg_type(decl):
    d = (decl or "").upper()
    if "INT" in d:
        return "bigint"
    if any(k in d for k in ("REAL", "FLOA", "DOUB")):
        return "double precision"
    if "BLOB" in d:
        return "bytea"
    return "text"


def ident(name):
    return '"' + name.replace('"', '""') + '"'


def cell(v):
    if isinstance(v, bytes):
        return "\\x" + v.hex()
    if isinstance(v, str):
        return v.replace("\x00", "")
    return v


def main(dump_path):
    src = sqlite3.connect(":memory:")
    with open(dump_path, encoding="utf-8") as f:
        src.executescript(f.read())
    tables = [
        r[0]
        for r in src.execute("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
        if not r[0].startswith(("sqlite_", "_cf_"))
    ]
    out = sys.stdout
    out.write("\\set ON_ERROR_STOP on\nBEGIN;\nDROP SCHEMA IF EXISTS public CASCADE;\nCREATE SCHEMA public;\n")
    for t in tables:
        cols = list(src.execute(f"PRAGMA table_info({ident(t)})"))
        defs = [f"{ident(c[1])} {pg_type(c[2])}" for c in cols]
        pk = [c[1] for c in sorted(cols, key=lambda c: c[5]) if c[5]]
        if pk:
            defs.append("PRIMARY KEY (" + ", ".join(ident(c) for c in pk) + ")")
        out.write(f"CREATE TABLE {ident(t)} ({', '.join(defs)});\n")
        names = ", ".join(ident(c[1]) for c in cols)
        out.write(f"COPY {ident(t)} ({names}) FROM STDIN WITH (FORMAT csv);\n")
        buf = io.StringIO()
        w = csv.writer(buf, quoting=csv.QUOTE_NOTNULL, lineterminator="\n")
        for row in src.execute(f"SELECT {names} FROM {ident(t)}"):
            w.writerow([cell(v) for v in row])
        out.write(buf.getvalue())
        out.write("\\.\n")
    out.write("COMMIT;\n")
    print(f"{len(tables)} bảng", file=sys.stderr)


if __name__ == "__main__":
    main(sys.argv[1])
