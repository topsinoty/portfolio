from pathlib import Path
r=Path(__file__).resolve().parents[1]
parts=[p.read_text().strip() for p in sorted((r/'docs').glob('*.md'))]
parts.append((r/'CORE-API.md').read_text().strip().replace('# Interface reference','# Appendix · Core interface reference',1))
(r/'CORE.md').write_text('\n\n'.join(parts)+'\n')
