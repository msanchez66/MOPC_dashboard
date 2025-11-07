import pdfplumber
import re
from pathlib import Path

def analyze_pdf_structure(pdf_path):
    """Analyze PDF structure to understand how chapters are organized"""
    print(f"Analyzing: {pdf_path.name}\n")
    
    with pdfplumber.open(pdf_path) as pdf:
        print(f"Total pages: {len(pdf.pages)}\n")
        
        chapter_pattern = re.compile(r'CAP[ÍI]TULO\s+(\d+)|CAP\.\s+(\d+)', re.IGNORECASE)
        summary_pattern = re.compile(r'RESUMEN\s+TOTAL', re.IGNORECASE)
        
        chapters_found = []
        summary_found = False
        
        for page_num, page in enumerate(pdf.pages, 1):
            text = page.extract_text()
            if not text:
                continue
            
            # Check for RESUMEN TOTAL
            if summary_pattern.search(text) and not summary_found:
                print(f"Page {page_num}: Found RESUMEN TOTAL")
                summary_found = True
                # Print a sample of the text
                lines = text.split('\n')
                for i, line in enumerate(lines[:20]):
                    if summary_pattern.search(line):
                        print(f"  Sample lines around summary:")
                        for j in range(max(0, i-2), min(len(lines), i+10)):
                            print(f"    {lines[j]}")
                        break
            
            # Check for chapters
            chapter_matches = chapter_pattern.findall(text)
            if chapter_matches:
                for match in chapter_matches:
                    chapter_num = match[0] or match[1]
                    if chapter_num not in [c['num'] for c in chapters_found]:
                        # Find the line with the chapter
                        lines = text.split('\n')
                        chapter_line = None
                        for line in lines:
                            if chapter_pattern.search(line):
                                chapter_line = line.strip()
                                break
                        
                        chapters_found.append({
                            'num': chapter_num,
                            'page': page_num,
                            'line': chapter_line
                        })
                        print(f"Page {page_num}: Found CAPÍTULO {chapter_num}")
                        if chapter_line:
                            print(f"  Line: {chapter_line}")
                        
                        # Print surrounding context
                        for i, line in enumerate(lines):
                            if chapter_pattern.search(line):
                                print(f"  Context (5 lines after):")
                                for j in range(i+1, min(len(lines), i+6)):
                                    if lines[j].strip():
                                        print(f"    {lines[j]}")
                                break
        
        print(f"\n\nSummary:")
        print(f"  RESUMEN TOTAL found: {summary_found}")
        print(f"  Chapters found: {len(chapters_found)}")
        for ch in chapters_found:
            print(f"    - Capítulo {ch['num']} on page {ch['page']}")
        
        # Also check for tables
        print(f"\n\nChecking for tables:")
        total_tables = 0
        for page_num, page in enumerate(pdf.pages, 1):
            tables = page.extract_tables()
            if tables:
                total_tables += len(tables)
                print(f"  Page {page_num}: {len(tables)} table(s)")
                for i, table in enumerate(tables):
                    if table and len(table) > 0:
                        print(f"    Table {i+1}: {len(table)} rows, {len(table[0]) if table[0] else 0} columns")
                        if len(table) > 0:
                            print(f"      Header sample: {table[0][:3]}")
        
        print(f"\n  Total tables found: {total_tables}")

if __name__ == '__main__':
    # Try to find the specific PDF
    pdf_path = Path('TR_010824_DGOMV.pdf')
    
    if not pdf_path.exists():
        print(f"PDF not found: {pdf_path}")
        # Try other PDFs
        pdf_files = list(Path('.').glob('TR_*_DGOMV.pdf'))
        if pdf_files:
            pdf_path = pdf_files[0]
            print(f"Using: {pdf_path.name}")
    
    analyze_pdf_structure(pdf_path)

