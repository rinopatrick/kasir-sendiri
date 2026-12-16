$ImplementationBaseline = "762dc179d635e6ecc0c2acaf81738f74b40e02c6"
git merge-base --is-ancestor $ImplementationBaseline HEAD
if ($LASTEXITCODE -ne 0) { throw "checkout is not the documented baseline or its descendant" }
git diff --exit-code $ImplementationBaseline HEAD -- src scripts package.json package-lock.json
if ($LASTEXITCODE -ne 0) { throw "implementation surface differs; runbook invalid" }
Write-Output "__MRD_EXIT=$LASTEXITCODE"
