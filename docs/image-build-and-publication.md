# Build and Publish the Scanner SD-Card Image

**Audience:** Release owner  
**Purpose:** Create a reusable image from a physically accepted reference appliance

This procedure uses Windows PowerShell for workstation tasks. The only Linux commands are run remotely on the Raspberry Pi over SSH.

---

## 1. Image model

The image is captured from a known-good Raspberry Pi after the complete scanner installation and approved production release have passed physical acceptance. The preparation script removes clinic-specific configuration and the reference Pi's cloned operating-system identity.

It retains the QR authorization material and approved production release. Treat the image as a controlled deployment artifact; do not publish it in the public source repository.

---

## 2. Prepare the reference appliance

1. Use the qualified Raspberry Pi 4 hardware and operating-system baseline.
2. Follow the full [Scanner Appliance Installation Guide](installation.md).
3. Install the approved production release.
4. Complete the physical display, QR, test-patient, and power-cycle acceptance checks.
5. On the Windows provisioning workstation, make sure the scanner repository is at the approved, reviewed commit containing the `image` directory. Record the commit. Use a clean checkout; do not use uncommitted or development-only image-preparation files.

   **Windows PowerShell:**

   ```powershell
   Set-Location C:\dev\multimedica-scanner
   git status --short
   git log -1 --oneline
   ```

   `git status --short` must produce no output. If it lists files, stop and resolve which approved revision should be used before continuing. Do not discard local changes just to make the status clean.

6. Confirm SSH access from Windows to the reference Pi. Set `$piHost` to the account and host/IP that you have already verified for SSH. For example:

   ```powershell
   $piHost = "multimedica_edge@MultimedicaScanner1"
   $sshKey = Join-Path $env:USERPROFILE ".ssh\multimedica_scanner_ed25519"
   if (-not (Test-Path -LiteralPath $sshKey)) { throw "Provisioning SSH key not found: $sshKey" }
   ssh -i $sshKey -o IdentitiesOnly=yes $piHost "hostname"
   ```

   The hostname output must identify the intended reference Pi. If SSH uses an IP address, substitute that address. Do not bypass SSH host-key checking.

7. Transfer the complete `image` directory from the repository to the Pi's home directory. The script needs the two companion files alongside it; the full repository is not needed on the Pi.

   **Windows PowerShell, from `C:\dev\multimedica-scanner`:**

   ```powershell
   scp -i $sshKey -o IdentitiesOnly=yes -r .\image "${piHost}:/home/multimedica_edge/image"
   if ($LASTEXITCODE -ne 0) { throw "Transfer of image directory failed." }
   ```

   Windows Git installation normally includes `ssh.exe` and `scp.exe`. If PowerShell reports that `scp` is not recognized, install/enable the Windows OpenSSH Client or use the Git for Windows `scp.exe`.

8. Verify the transferred files before running the preparation script:

   **Windows PowerShell:**

   ```powershell
   ssh -i $sshKey -o IdentitiesOnly=yes $piHost "ls -l /home/multimedica_edge/image/prepare-golden-image.sh /home/multimedica_edge/image/multimedica-image-firstboot /home/multimedica_edge/image/multimedica-image-firstboot.service"
   if ($LASTEXITCODE -ne 0) { throw "Required image-preparation files are missing." }
   ```

9. Windows transfers may give shell scripts CRLF line endings, which Bash cannot execute correctly. Convert the transferred scripts to Linux LF line endings, then run the preparation script. This command first verifies each script is present.

   **Windows PowerShell invoking commands on the Pi:**

   ```powershell
   ssh -i $sshKey -o IdentitiesOnly=yes -tt $piHost "test -f /home/multimedica_edge/image/prepare-golden-image.sh && test -f /home/multimedica_edge/image/multimedica-image-firstboot && sed -i 's/\r$//' /home/multimedica_edge/image/prepare-golden-image.sh /home/multimedica_edge/image/multimedica-image-firstboot && sudo bash /home/multimedica_edge/image/prepare-golden-image.sh"
   if ($LASTEXITCODE -ne 0) { throw "Image preparation failed. Do not power off or capture until the error is understood." }
   ```

   On successful completion, the script reports `Image preparation complete`. It stops scanner services, removes clinic Wi-Fi, station, and cloud configuration, retains the QR authorization token and approved production release, enables first-boot initialization, removes cloned machine identity, and clears kiosk browser data and logs. This prepares the reference card for capture and is intentionally not an ordinary installation step.

10. Power off the Pi and wait for it to shut down:

    **Windows PowerShell:**

    ```powershell
    ssh -i $sshKey -o IdentitiesOnly=yes -tt $piHost "sudo systemctl poweroff"
    ```

    The SSH connection will close as the Pi shuts down; this is expected. Do not boot the reference card again before capturing it, because booting would run the enabled first-boot initialization. Once the Pi is fully powered off, remove its microSD card.

---

## 3. Capture the complete card to an image file

Use a trusted Windows workstation and a microSD card reader. Raspberry Pi Imager v2.0.12 writes an image to a card; it does not read a card into an image file. Do not copy the visible files from the small Windows-readable boot partition. That would omit the Linux partition and would not create a complete card image.

Use Win32 Disk Imager's **Read** function to capture the entire physical card:

1. Insert the powered-off reference card into the reader.
2. Open Win32 Disk Imager.
3. Select the drive letter assigned to the microSD card. Confirm the capacity/device carefully; reading the wrong drive captures the wrong device.
4. Choose an output file in a folder with enough free space, for example:

   ```text
   C:\Users\<username>\Downloads\multimedica-scanner-<image-version>.img
   ```

5. Click **Read**. In Win32 Disk Imager, Read copies the full card into the selected `.img` file. Do not click **Write**; Write erases/overwrites the selected card.
6. Wait for the read to complete. Confirm that the `.img` exists and is roughly the size of the card's full capacity.

The target card for later deployments must have at least as many bytes as the reference card, even when both cards have the same nominal size. Prefer one standardized card model for reference and field installations.

---

## 4. Compress the image and create its checksum

These examples use 7-Zip from Windows PowerShell. They assume 7-Zip is installed in the standard location and that the `.img` is in the Downloads folder. Replace `2.0.2` with the image version you assign; it need not equal the scanner software version.

Set paths and confirm that the source image exists and has nonzero length:

```powershell
$imageVersion = "2.0.2"
$img = Join-Path $env:USERPROFILE "Downloads\multimedica-scanner-$imageVersion.img"
$sevenZip = Join-Path $env:ProgramFiles "7-Zip\7z.exe"

if (-not (Test-Path -LiteralPath $img)) { throw "Source image not found: $img" }
if ((Get-Item -LiteralPath $img).Length -eq 0) { throw "Source image is empty." }
if (-not (Test-Path -LiteralPath $sevenZip)) { throw "7-Zip was not found: $sevenZip" }

$compressed = "$img.xz"
$checksumFile = "$compressed.sha256"
```

Compress to XZ format at maximum compression. This can take a long time, particularly for a multi-gigabyte disk image. Leave the process running until 7-Zip finishes and returns to the PowerShell prompt.

```powershell
Remove-Item -LiteralPath $compressed, $checksumFile -ErrorAction SilentlyContinue
& $sevenZip a -txz -mx=9 $compressed $img
if ($LASTEXITCODE -ne 0) { throw "XZ compression failed." }
```

Test the archive and confirm that the output is larger than the 32-byte empty XZ placeholder that may have been created by a prior failed attempt:

```powershell
& $sevenZip t $compressed
if ($LASTEXITCODE -ne 0) { throw "The XZ archive failed its integrity test." }
Get-Item -LiteralPath $compressed | Select-Object Name, Length
if ((Get-Item -LiteralPath $compressed).Length -le 32) { throw "Compressed image is missing or invalid." }
```

Create a SHA-256 checksum sidecar for the compressed file. The sidecar uses the conventional format: hash, two spaces, and the compressed file name.

```powershell
$hash = (Get-FileHash -LiteralPath $compressed -Algorithm SHA256).Hash.ToLowerInvariant()
"$hash  $([IO.Path]::GetFileName($compressed))" |
    Set-Content -LiteralPath $checksumFile -NoNewline -Encoding ascii
```

Verify all three output files:

```powershell
Get-Item -LiteralPath $img, $compressed, $checksumFile |
    Select-Object Name, Length
```

The `.img` is the uncompressed source, `.img.xz` is the deployable compressed image, and `.img.xz.sha256` is its checksum. Do not publish an archive or checksum left over from a failed compression attempt.

---

## 5. Validate on a second appliance

Write the candidate `.img.xz` to a different card and Raspberry Pi using [Deploy a Scanner from the Prebuilt SD-Card Image](image-deployment.md). Before writing, verify the checksum in Windows PowerShell:

```powershell
$compressed = Join-Path $env:USERPROFILE "Downloads\multimedica-scanner-$imageVersion.img.xz"
$checksumFile = "$compressed.sha256"
$expected = ((Get-Content -LiteralPath $checksumFile -Raw).Trim() -split '\s+')[0].ToLowerInvariant()
$actual = (Get-FileHash -LiteralPath $compressed -Algorithm SHA256).Hash.ToLowerInvariant()
if ($expected -ne $actual) { throw "Image checksum does not match." }
"Checksum verified: $actual"
```

Require:

- checksum verification;
- first boot without manual Linux or SSH configuration;
- no retained clinic Wi-Fi, station, or cloud configuration;
- successful Wi-Fi, station, and cloud QR scans;
- correct approved production release;
- successful test-patient scan; and
- successful controlled power cycle.

The release owner should additionally confirm that the clone received a unique machine identity and maintenance host keys. These are engineering acceptance checks, not field-installer tasks.

---

## 6. Store the release set

Store these items together in the controlled deployment location:

```text
multimedica-scanner-<image-version>.img.xz
multimedica-scanner-<image-version>.img.xz.sha256
multimedica-scanner-<image-version>-release-notes.md
```

The release notes must identify the image version, source commit, Raspberry Pi OS build, bootstrap version, production release version, reference-card model and byte capacity, validation date, and physical acceptance owner. Store the image and checksum securely; the image contains the retained QR authorization token.
