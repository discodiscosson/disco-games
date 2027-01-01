"""Backup and offline verification. No restore-to-production option."""
from pathlib import Path
import argparse, datetime, hashlib, json, os, plistlib, re, shutil, subprocess, sys, tempfile

BIN = Path(shutil.which('pg_dump') or '/Applications/Postgres.app/Contents/Versions/17/bin/pg_dump').parent
NAMES = ('guess-the-career', 'mumla')


def digest(file):
    h = hashlib.sha256()
    with file.open('rb') as src:
        for block in iter(lambda: src.read(1048576), b''):
            h.update(block)
    return h.hexdigest()


def pg(name, *args, interactive=False):
    # No inherited libpq connection parameters, passfiles, startup files or URLs.
    with tempfile.TemporaryDirectory() as home:
        subprocess.run([BIN / name, *args], check=True,
                       env={'PATH':'/usr/bin:/bin', 'HOME':home, 'LC_ALL':'C',
                            'PGCONNECT_TIMEOUT':'15','PGPASSFILE':'/dev/null',
                            'PGOPTIONS':'-c default_transaction_read_only=on'},
                       stdin=None if interactive else subprocess.DEVNULL,
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def verify(directory, trusted=None):
    if directory.is_symlink() or not directory.is_dir():
        raise ValueError('Invalid directory')
    manifest = directory/'SHA256.json'
    if manifest.is_symlink() or not manifest.is_file():
        raise ValueError('Incomplete set')
    if trusted is not None and digest(manifest) != trusted:
        raise ValueError('Untrusted manifest')
    checks = json.loads(manifest.read_text())
    if set(checks) != set(NAMES):
        raise ValueError('Incomplete manifest')
    for name in NAMES:
        file = directory/(name+'.dump')
        if file.is_symlink() or not file.is_file() or digest(file) != checks[name]:
            raise ValueError('Checksum mismatch')
        pg('pg_restore', '--exit-on-error', '--file=/dev/null', file)
    return digest(manifest)


def backup(root, connections, *, local=False):
    if len(connections)!=2 or connections[0]==connections[1]:
        raise ValueError('Two distinct projects required')
    prefix = datetime.datetime.now(datetime.timezone.utc).strftime('disco-%Y%m%dT%H%M%SZ-')
    partial = Path(tempfile.mkdtemp(prefix='.'+prefix,dir=root))
    try:
        checks = {}
        for name, connection in zip(NAMES, connections):
            file = partial/(name+'.dump')
            if not local:
                print('Database password for '+name+' (hidden)',flush=True)
            pg('pg_dump','--format=custom','--file',file,*connection,interactive=not local)
            file.chmod(0o600)
            toc = subprocess.run([BIN/'pg_restore','--list',file], check=True,
                                 stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,env={'LC_ALL':'C'})
            if b' TABLE DATA ' not in toc.stdout:
                raise ValueError('Missing data sections')
            checks[name]=digest(file)
        (partial/'SHA256.json').write_text(json.dumps(checks,sort_keys=True)+'\n')
        fingerprint=verify(partial)
        target=partial.with_name(partial.name[1:])
        if target.exists():
            raise FileExistsError()
        partial.rename(target)
        return target,fingerprint
    finally:
        if partial.exists():
            shutil.rmtree(partial)


def main():
    os.umask(0o077)
    parser=argparse.ArgumentParser()
    modes=parser.add_subparsers(dest='mode',required=True)
    save=modes.add_parser('save')
    save.add_argument('volume',type=Path)
    save.add_argument('--ca',type=Path,required=True)
    check=modes.add_parser('verify')
    check.add_argument('folder',type=Path)
    check.add_argument('--trusted',required=True)
    args=parser.parse_args()
    if args.mode=='verify':
        verify(args.folder,args.trusted)
        print('Both archives match and decode successfully.')
        return
    root=args.volume.resolve(strict=True)
    if root.parent!=Path('/Volumes') or not os.path.ismount(root) or not args.ca.is_file():
        raise ValueError('Mount and CA required')
    info=plistlib.loads(subprocess.check_output(['/usr/sbin/diskutil','info','-plist',root],stderr=subprocess.DEVNULL))
    if info.get('FileVault') is not True or info.get('Internal') is not False:
        raise ValueError('External encrypted volume required')
    if not sys.stdin.isatty():
        raise ValueError('Use interactive Terminal')
    connections=[]
    for name in NAMES:
        host=input('Direct db.<project-ref>.supabase.co host for '+name+': ').strip()
        if not re.fullmatch(r'db\.[a-z0-9]{20}\.supabase\.co',host):
            raise ValueError('Direct host required')
        connections.append(['-W','-h',host,'-p','5432','-U','postgres','-d','postgres'])
    # Enforce certificate and host verification, including when PG* was supplied.
    ca=str(args.ca.resolve(strict=True))
    for connection in connections:
        connection[-1]="dbname=postgres sslmode=verify-full sslrootcert='"+ca.replace('\\','\\\\').replace("'","\\'")+"'"
    folder,key=backup(root,connections)
    print('Verified set:',folder.name)
    print('Save manifest SHA-256 separately:',key)


if __name__=='__main__':
    try:
        main()
    except (OSError,ValueError,subprocess.SubprocessError,EOFError):
        sys.exit('Backup or verification stopped. Check encrypted volume, CA, project hosts, access, capacity and archive integrity.')
