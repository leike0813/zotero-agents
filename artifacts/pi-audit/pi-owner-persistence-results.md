# Pi owner persistence benchmark

- Repository HEAD: `b761719550c616e24451c6e810fb16b0a2c7c0dc`; the current column is the working-tree snapshot captured when this run started (hashes below identify it)
- Baseline commit: `b761719550c616e24451c6e810fb16b0a2c7c0dc`
- Samples per cell: 5 (fresh process and fresh seed per sample)
- Timed work: one `appendPiConversationFact` or one one-fact `commitPiOwnerFacts` call after 1000 / 10000 entry seed histories
- Seed and final verification are excluded from elapsed time
- Runtime: Node v24.12.0, linux/x64
- Baseline tree: current `src` mirror with only the two measured files replaced by their baseline versions

## Measured source files

| File | Baseline SHA-256 | Current SHA-256 |
| --- | --- | --- |
| src/modules/piOwnerPersistence.ts | `965abe12d34d368d8fdd5f3125b883f9556454fb1b6752584df9bdec261ce909` | `a7524f2be2e853d5077b1d360839023145429735af686985382d917087f3d606` |
| src/modules/piTranscriptStore.ts | `a09c65411b5edd9574af0f199595da607fefa0f7386c0ece7c00de873014ffc5` | `b11b3fafdd1fce3eee95ce06c9f01a3418b7054d67dcd1316c1b2fd785996ead` |

## Results

The scan column is the full transcript inspection count in the measured call, derived from the measured module snapshots. The index column is observed from file identity: `replace` means the index inode changed (atomic whole-file replacement); `append-in-place` means it did not.

| History | Operation | Variant | Median ms | Min ms | Max ms | n | Full scans | Index write | transcript Δ bytes | index bytes written | index bytes before → after |
| ---: | --- | --- | ---: | ---: | ---: | ---: | ---: | --- | ---: | ---: | --- |
| 1000 | append | baseline | 36.212 | 35.159 | 43.552 | 5 | 2 | replace (5/5) | 195 | 69371 | 69300 → 69371 |
| 1000 | append | current | 25.378 | 23.781 | 29.079 | 5 | 1 | append-in-place | 195 | 71 | 69300 → 69371 |
| 1000 | commit | baseline | 42.346 | 39.057 | 68.249 | 5 | 2 | replace (5/5) | 195 | 69371 | 69300 → 69371 |
| 1000 | commit | current | 24.149 | 22.396 | 30.723 | 5 | 1 | append-in-place | 195 | 71 | 69300 → 69371 |
| 10000 | append | baseline | 165.903 | 152.591 | 196.361 | 5 | 2 | replace (5/5) | 197 | 713121 | 713048 → 713121 |
| 10000 | append | current | 98.791 | 81.330 | 160.697 | 5 | 1 | append-in-place | 197 | 73 | 713048 → 713121 |
| 10000 | commit | baseline | 170.529 | 150.618 | 198.470 | 5 | 2 | replace (5/5) | 197 | 713121 | 713048 → 713121 |
| 10000 | commit | current | 98.616 | 76.782 | 112.158 | 5 | 1 | append-in-place | 197 | 73 | 713048 → 713121 |

The transcript delta is the canonical JSONL append size. Index bytes written is the whole index size for an atomic replacement and only the appended rows for an in-place append; index bytes before/after report the actual file sizes.
