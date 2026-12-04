"""One systemd Unix-socket connection. Only this host process talks to Docker."""
import json
import subprocess
import sys
import tempfile
import uuid


IMAGE = "repomind-verify:v1"
DOCKER = "/usr/bin/docker"
LIMIT = 32 * 1024 * 1024


def serve(stream, health_only=False):
    header = stream.readline(32).strip()
    if header == b"PING":
        ready = subprocess.run([DOCKER, "image", "inspect", IMAGE], stdout=subprocess.DEVNULL,
                               stderr=subprocess.DEVNULL, timeout=5).returncode == 0
        return {"ready": ready, "message": "Isolated Docker runner ready." if ready else "Docker test image is unavailable."}
    if health_only:
        raise ValueError("The readiness socket only accepts PING.")
    if not header.isdigit() or not 0 < int(header) <= LIMIT:
        raise ValueError("Invalid test workspace length.")
    packet = stream.read(int(header))
    if len(packet) != int(header):
        raise ValueError("Incomplete test workspace.")
    name = "repomind-verify-" + uuid.uuid4().hex
    command = [DOCKER, "run", "--rm", "--pull=never", "--name", name, "--network=none",
               "--read-only", "--cap-drop=ALL", "--security-opt=no-new-privileges",
               "--user=65534:65534", "--memory=512m", "--memory-swap=512m", "--cpus=1",
               "--pids-limit=64", "--ulimit", "nofile=256:256", "--log-driver=none",
               "--tmpfs", "/workspace:rw,nosuid,nodev,size=96m,uid=65534,gid=65534",
               "--tmpfs", "/tmp:rw,nosuid,nodev,size=32m,mode=1777",
               "-e", "HOME=/tmp", "-e", "PYTEST_DISABLE_PLUGIN_AUTOLOAD=1",
               "-i", IMAGE, "python", "-I", "/opt/repomind/run_archive.py"]
    with tempfile.TemporaryFile() as log:
        try:
            result = subprocess.run(command, input=packet, stdout=log, stderr=subprocess.STDOUT, timeout=60)
            log.seek(0)
            output = log.read(128 * 1024).decode("utf-8", "replace")
            if log.read(1):
                log.seek(-16384, 2)
                output += "\n[output truncated]\n" + log.read().decode("utf-8", "replace")
            if result.returncode == 125:
                return {"status": "BLOCKED", "exit_code": 125, "stderr": output}
            return {"status": "COMPLETED" if result.returncode == 0 else "FAILED",
                    "exit_code": result.returncode, "stdout": output}
        except subprocess.TimeoutExpired:
            return {"status": "TIMEOUT", "exit_code": 124, "stderr": "Docker verification exceeded 60 seconds."}
        finally:
            subprocess.run([DOCKER, "rm", "-f", name], stdout=subprocess.DEVNULL,
                           stderr=subprocess.DEVNULL, timeout=7)


if __name__ == "__main__":
    try:
        reply = serve(sys.stdin.buffer, health_only=sys.argv[1:] == ["--health-only"])
    except (ValueError, OSError, subprocess.SubprocessError) as exc:
        reply = {"status": "BLOCKED", "exit_code": 1, "stderr": str(exc)}
    sys.stdout.write(json.dumps(reply))
