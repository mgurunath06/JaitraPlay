$ErrorActionPreference = 'Stop'
Push-Location "$PSScriptRoot\..\.."
try {
    nvidia-smi --query-gpu=name,driver_version,memory.total --format=csv,noheader
    if ($LASTEXITCODE) { throw 'NVIDIA driver check failed.' }
    uv.exe venv --python 3.12 --allow-existing .local/face-eval-venv
    if ($LASTEXITCODE) { throw 'Cannot prepare the evaluation environment.' }
    $python = '.\.local\face-eval-venv\Scripts\python.exe'
    uv.exe pip install --python $python -r deploy/face_eval/requirements-gpu.txt
    if ($LASTEXITCODE) { throw 'Evaluation dependency installation failed.' }
    foreach ($check in 'check_cuda', 'check_models') {
        & $python "deploy/face_eval/$check.py"
        if ($LASTEXITCODE) { throw "$check failed." }
    }
} finally {
    Pop-Location
}
