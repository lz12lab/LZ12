# Releasing LZ12

Every public release must have its own annotated Git tag. The installer downloads the source for that exact tag. Never move a published tag. If a fix is needed, publish a new patch version.

1. Update the version in `package.json`, both root version fields in `package-lock.json`, the `version` line in `install.sh`, and the installer links in both README files.
2. Run `npm test` and `npm run regression`. Review the files to publish for private data. Use only synthetic examples and screenshots. Commit the release on `main`.
3. Run the following checks from the repository root in Bash. Use the printed tag for the release.

```bash
set -euo pipefail
test "$(git branch --show-current)" = main
test -z "$(git status --porcelain)"
version=$(node -p 'require("./package.json").version')
tag="v$version"
test "$(node -p 'require("./package-lock.json").version')" = "$version"
test "$(node -p 'require("./package-lock.json").packages[""].version')" = "$version"
grep -Fxq "version=$tag" install.sh
grep -Fq 'refs/tags/$version' install.sh
for doc in README.md README.zh-CN.md; do
  links=$(grep -Eo 'https://raw.githubusercontent.com/lz12lab/LZ12/[^ /]+/install.sh' "$doc" | sort -u)
  test "$links" = "https://raw.githubusercontent.com/lz12lab/LZ12/$tag/install.sh"
done
bash -n install.sh
echo "Verified $tag"
```

4. Create and push the tag together with the release commit. Run in the same shell after the checks pass.

```bash
git tag -a "$tag" -m "LZ12 $tag"
git push --atomic origin main "refs/tags/$tag"
```

5. Download the tagged installer from the public URL and compare it with the checked-in copy. Test it in an isolated Linux account. Publish English notes with `gh release create "$tag" --verify-tag`, attaching `install.sh` and its SHA-256 checksum. Verify the published tag, assets and source archive.
