cd "C:\Projects\Apollo X Working"
git add -A
@'
PEX: a supply job can have more than one PEX return job

A PEX supply job (for example BRE969) can now be linked to two or more PEX return jobs (BRE1020 and another). Each return job is its own PEX unit with its own status and stock entry, and each shows the same supply job.

- Typing a PEX supply job's number in a PEX return job's Previous job number links the return job to it, even when the supply job already has a return job.
- The supply job's PEX panel lists every return job with its own status, History and Unlink, and "Link another PEX return" stays available after the first is linked.
- New POST /api/v1/pex/[id]/unlink unlinks one return job by its PEX record; unlinking a second return deletes its record instead of leaving an empty supply record.
- The printed Job Card lists every return job.
- Database: PexRecord.supplyJobId is no longer unique (migration 20261201090000_pex_supply_many_returns); Job.pexAsSupply becomes pexSupplyRecords (the job screen still gets pexAsSupply, the first record).

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01UwKrkxX8njJN9P2UvfUiGX
'@ | Set-Content -Path commit-msg.txt -Encoding UTF8
git commit -F commit-msg.txt
Remove-Item commit-msg.txt
git push
