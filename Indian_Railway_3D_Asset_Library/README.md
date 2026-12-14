# Indian Railway 3D Asset Library (work in progress)
## Layout
Numbered folders 01-10 as specified. `asset_manifest.csv` lists every downloaded asset with source URL, licence, status.
`MISSING_ASSETS_REPORT.md` lists what is not sourced yet.
## Fetch / rebuild
    python3 tools/fetch_polyhaven.py      # downloads CC0 Poly Haven FBX+textures (1k), verifies md5, appends manifest rows
    (delete asset_manifest.csv first if re-running, to avoid duplicate rows)
## Zip
    cd .. && zip -r Indian_Railway_3D_Asset_Library.zip Indian_Railway_3D_Asset_Library
## Unity 6
Copy a model folder (FBX + textures/) into Assets/. FBX materials use Blender-style PBR; assign URP Lit (or HDRP Lit) and plug diff / nor_gl (set Texture Type: Normal map) / rough (Unity expects smoothness: invert) / AO. Units: Poly Haven FBX is in metres.
## Blender
File > Import > FBX, or use the .blend from Poly Haven (add `blend` to the script) and File > Append into 08_Blender_Source/master_library.blend.
## Not done yet
Master .blend, Unity package, audio. Blender/Unity are not installed on this machine.
