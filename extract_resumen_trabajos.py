import pdfplumber
import pandas as pd
import re
from pathlib import Path
from openpyxl import Workbook
from openpyxl.styles import Font, Alignment, PatternFill, Border, Side

def parse_filename(filename):
    """Extract date information from filename"""
    match = re.search(r'TR_(\d{2})(\d{2})(\d{2})_DGOMV\.pdf', filename)
    if match:
        initial_month = match.group(1)
        end_month = match.group(2)
        year = '20' + match.group(3)
        return initial_month, end_month, year
    return None, None, None

def normalize_unit(unit):
    """Normalize unit names"""
    if not unit:
        return ''
    unit = str(unit).upper().strip()
    unit_map = {
        'M2': 'M²', 'M3': 'M³', 'MTS': 'M', 'MT': 'M',
        'UND': 'UN', 'UNIDAD': 'UN', 'UNIDADES': 'UN',
        'KM': 'KM', 'M': 'M'
    }
    return unit_map.get(unit, unit)

def extract_provincias_table(pdf):
    """Extract the Provincias table from page 4"""
    # Page 4 is index 3 (0-based)
    if len(pdf.pages) < 4:
        return []
    
    page = pdf.pages[3]  # Page 4 (0-indexed)
    tables = page.extract_tables()
    
    provincias_data = []
    
    for table in tables:
        if not table or len(table) < 2:
            continue
        
        # Look for table with "PROVINCIA" or "PROVINCIAS" in header
        header_text = ' '.join([str(cell) for cell in (table[0] if table else [])]).upper()
        
        if 'PROVINCIA' in header_text:
            # Process rows
            for row in table[1:]:
                if not row or len(row) < 2:
                    continue
                
                row_data = [str(cell).strip() if cell else '' for cell in row]
                
                # Expected format: No | Provincia | Intervención (X or empty)
                if len(row_data) >= 3:
                    no = row_data[0]
                    provincia = row_data[1]
                    intervencion = row_data[2].upper().strip()
                    
                    # Replace X with "Yes", empty with "No"
                    if intervencion == 'X':
                        intervencion = 'Yes'
                    elif not intervencion:
                        intervencion = 'No'
                    
                    if provincia:  # Only add if provincia exists
                        provincias_data.append({
                            'No': no,
                            'Provincia': provincia,
                            'Intervención': intervencion
                        })
    
    return provincias_data

def extract_sections_with_summaries(pdf):
    """Extract sections starting from page 5, get section number, title, and first summary table"""
    sections_dict = {}  # Use dict to avoid duplicates and keep only main sections
    
    # Known section keywords
    section_keywords = ['TRABAJOS', 'TRABAJO', 'BRIGADA', 'BRIGADAS', 'OPERATIVO', 'OPERATIVOS', 
                       'PROYECTO', 'PROYECTOS', 'PROVINCIA', 'PROVINCIAS']
    
    # Start from page 5 (index 4)
    for page_num in range(4, len(pdf.pages)):  # Pages 5 onwards (0-indexed)
        page = pdf.pages[page_num]
        text = page.extract_text()
        if not text:
            continue
        
        tables = page.extract_tables()
        lines = text.split('\n')
        
        for line in lines:
            line_clean = line.strip()
            
            # Check for numbered section header
            section_match = re.match(r'^(\d+)[.\s]+(.+)$', line_clean)
            if section_match:
                section_num = section_match.group(1)
                section_title = section_match.group(2).strip()
                
                # Skip subsections - if title starts with a number followed by space (like "1 LEVANTAMIENTO")
                title_starts_with_num = re.match(r'^\d+\s+', section_title)
                if title_starts_with_num:
                    continue
                
                # Only accept if it contains section keywords and is reasonably long
                title_upper = section_title.upper()
                has_keyword = any(keyword in title_upper for keyword in section_keywords)
                is_reasonable_length = 10 <= len(section_title) <= 150
                
                # Skip if it's a subsection pattern
                has_subsection = re.search(r'\d+\.\d+', section_title)
                
                if has_keyword and is_reasonable_length and not has_subsection:
                    if 1 <= int(section_num) <= 11:  # Only main sections 1-11
                        # Only keep the first occurrence of each section number
                        if section_num not in sections_dict:
                            # Find the first summary table after this section header
                            summary_data = extract_section_summary_table(pdf, page_num, section_num)
                            
                            sections_dict[section_num] = {
                                'numero': section_num,
                                'titulo': section_title,
                                'page': page_num + 1,  # 1-indexed
                                'summary': summary_data
                            }
    
    # Convert to list, sorted by section number
    sections = [sections_dict[key] for key in sorted(sections_dict.keys(), key=int)]
    return sections

def extract_section_summary_table(pdf, start_page_idx, section_num):
    """Extract the first summary table after a section header"""
    summary_items = []
    
    # Look in the same page and next few pages for a summary table
    for page_offset in range(0, 3):  # Check current page and next 2 pages
        page_idx = start_page_idx + page_offset
        if page_idx >= len(pdf.pages):
            break
        
        page = pdf.pages[page_idx]
        tables = page.extract_tables()
        
        for table in tables:
            if not table or len(table) < 2:
                continue
            
            # Check if this is a summary table (has "RESUMEN" in header)
            header_text = ' '.join([str(cell) for cell in (table[0] if table else [])]).upper()
            
            if 'RESUMEN' in header_text:
                # Extract data from this table
                # Look for columns: TRABAJOS REALIZADOS | CANTIDAD | UNIDAD
                for row in table[1:]:
                    if not row:
                        continue
                    
                    row_data = [str(cell).strip() if cell else '' for cell in row]
                    row_data = [cell for cell in row_data if cell]
                    
                    if len(row_data) < 2:
                        continue
                    
                    # Try to identify columns
                    trabajo = ''
                    cantidad = ''
                    unidad = ''
                    
                    # If we have 3+ columns, assume: Trabajo | Cantidad | Unidad
                    if len(row_data) >= 3:
                        trabajo = row_data[0]
                        cantidad = row_data[1]
                        unidad = normalize_unit(row_data[2]) if len(row_data) > 2 else ''
                    elif len(row_data) == 2:
                        # Two columns - try to identify
                        # Check if second is a number
                        if re.search(r'\d', row_data[1]):
                            trabajo = row_data[0]
                            cantidad = row_data[1]
                        else:
                            trabajo = ' '.join(row_data)
                    
                    if trabajo and cantidad:
                        summary_items.append({
                            'Trabajos realizados': trabajo,
                            'Cantidad': cantidad,
                            'Unidad': unidad
                        })
                
                # If we found summary items, return them (only first summary table)
                if summary_items:
                    return summary_items
    
    return summary_items

def extract_resumen_total(pdf):
    """Extract RESUMEN TOTAL table (usually on page 3)"""
    summary_items = []
    
    # Look for the summary table (usually on page 3, index 2)
    for page_num in [2, 3]:
        if page_num > len(pdf.pages):
            continue
        
        page = pdf.pages[page_num - 1]
        tables = page.extract_tables()
        
        for table in tables:
            if not table or len(table) < 1:
                continue
            
            # Look for table with "TOTALIDAD" or "RESUMEN" in header
            header_text = ' '.join([str(cell) for cell in (table[0] if table else [])]).upper()
            
            if 'TOTALIDAD' in header_text or ('RESUMEN' in header_text and 'TOTAL' in header_text):
                # The table might be in a single cell with line breaks
                first_cell = str(table[0][0]) if table[0] and table[0][0] else ''
                
                if '\n' in first_cell:
                    # Parse line by line
                    lines = first_cell.split('\n')
                    current_item = ''
                    current_quantity = ''
                    current_unit = ''
                    
                    for line in lines:
                        line = line.strip()
                        if not line or 'RESUMEN' in line.upper() or 'TOTALIDAD' in line.upper() or 'TOTAL' in line.upper():
                            continue
                        
                        # Try to extract: Description Quantity Unit
                        # Pattern: "Trabajos de limpieza 18,600.95 km"
                        # Match numbers with units
                        match = re.search(r'(.+?)\s+(\d{1,3}(?:[.,]\d{3})*(?:[.,]\d+)?)\s*([kmKMmM²²³³unUNundUND]+)', line, re.IGNORECASE)
                        if match:
                            # Save previous item if exists
                            if current_item:
                                summary_items.append({
                                    'Item': current_item.strip(),
                                    'Cantidad': current_quantity,
                                    'Unidad': normalize_unit(current_unit)
                                })
                            
                            current_item = match.group(1).strip()
                            current_quantity = match.group(2)
                            current_unit = match.group(3)
                        else:
                            # Check if line ends with a number and unit
                            match2 = re.search(r'(.+?)\s+(\d{1,3}(?:[.,]\d{3})*(?:[.,]\d+)?)\s*([kmKMmM²²³³unUNundUND]+)', line)
                            if match2:
                                if current_item:
                                    summary_items.append({
                                        'Item': current_item.strip(),
                                        'Cantidad': current_quantity,
                                        'Unidad': normalize_unit(current_unit)
                                    })
                                current_item = match2.group(1).strip()
                                current_quantity = match2.group(2)
                                current_unit = match2.group(3)
                            elif current_item:
                                # Continue building the item description
                                current_item += ' ' + line
                    
                    # Don't forget the last item
                    if current_item:
                        summary_items.append({
                            'Item': current_item.strip(),
                            'Cantidad': current_quantity,
                            'Unidad': normalize_unit(current_unit)
                        })
                else:
                    # Standard table format
                    for row in table[1:]:
                        if not row:
                            continue
                        
                        row_data = [str(cell).strip() if cell else '' for cell in row]
                        row_data = [cell for cell in row_data if cell]
                        
                        if len(row_data) < 2:
                            continue
                        
                        # Extract: Description, Quantity, Unit
                        description = ''
                        quantity = ''
                        unit = ''
                        
                        if len(row_data) >= 3:
                            description = row_data[0]
                            quantity = row_data[1]
                            unit = normalize_unit(row_data[2]) if len(row_data) > 2 else ''
                        else:
                            # Parse mixed content
                            for cell in row_data:
                                if not cell:
                                    continue
                                
                                num_match = re.search(r'(\d{1,3}(?:[.,]\d{3})*(?:[.,]\d+)?)', cell)
                                if num_match and not quantity:
                                    quantity = num_match.group(1)
                                elif cell.upper() in ['M', 'M²', 'M2', 'M³', 'M3', 'KM', 'UN', 'UND', 'UNIDAD', 'UNIDADES', 'MT', 'MTS']:
                                    unit = normalize_unit(cell)
                                elif not num_match:
                                    if description:
                                        description += ' ' + cell
                                    else:
                                        description = cell
                        
                        if description.strip() or quantity:
                            summary_items.append({
                                'Item': description.strip(),
                                'Cantidad': quantity,
                                'Unidad': unit
                            })
    
    return summary_items

def match_work_item_with_resumen(work_item_name, resumen_total):
    """Match a work item name with RESUMEN TOTAL to get Cantidad and Unidad"""
    if not work_item_name or not resumen_total:
        return {'Cantidad': '', 'Unidad': ''}
    
    # Normalize work item name for matching
    work_normalized = work_item_name.upper().strip()
    
    # Extract key words from work item (remove common words)
    stop_words = {'DE', 'EN', 'Y', 'LA', 'LAS', 'LOS', 'EL', 'POR', 'DEL', 'A', 'CON'}
    work_words = set(re.findall(r'\b\w+\b', work_normalized))
    work_words = work_words - stop_words
    
    best_match = None
    best_score = 0
    
    for resumen_item in resumen_total:
        resumen_item_name = resumen_item.get('Item', '').upper().strip()
        
        if not resumen_item_name:
            continue
        
        # Extract key words from resumen item
        resumen_words = set(re.findall(r'\b\w+\b', resumen_item_name))
        resumen_words = resumen_words - stop_words
        
        # Calculate similarity
        if work_words and resumen_words:
            overlap = len(work_words & resumen_words)
            total_unique = len(work_words | resumen_words)
            similarity = overlap / total_unique if total_unique > 0 else 0
            
            # Also check if key words are contained
            if overlap > 0:
                # Boost score if important words match
                important_words = {'LIMPIEGA', 'DESBROCE', 'MALEZA', 'BOTES', 'IMBORNALES', 
                                 'PINTURA', 'CONSTRUCCION', 'ACERAS', 'CONTENES', 'MUROS'}
                important_overlap = len((work_words & resumen_words) & important_words)
                if important_overlap > 0:
                    similarity += 0.2
            
            if similarity > best_score:
                best_score = similarity
                best_match = resumen_item
        
        # Also try direct substring match (case-insensitive)
        if work_normalized in resumen_item_name or resumen_item_name in work_normalized:
            if 1.0 > best_score:  # Direct match is better
                best_score = 1.0
                best_match = resumen_item
    
    # Return match if similarity is high enough (lowered threshold)
    if best_match and best_score > 0.15:  # 15% word overlap
        return {
            'Cantidad': best_match.get('Cantidad', ''),
            'Unidad': best_match.get('Unidad', '')
        }
    
    return {'Cantidad': '', 'Unidad': ''}

def create_resumen_trabajos_file(pdf_path, year, sections, provincias_data, resumen_total):
    """Create the 'Resumen trabajos' Excel and CSV files"""
    
    wb = Workbook()
    wb.remove(wb.active)
    
    # Styles
    header_fill = PatternFill(start_color="366092", end_color="366092", fill_type="solid")
    header_font = Font(bold=True, color="FFFFFF", size=11)
    border = Border(
        left=Side(style='thin'),
        right=Side(style='thin'),
        top=Side(style='thin'),
        bottom=Side(style='thin')
    )
    
    # Sheet 1: Main table with sections and their summary data
    ws1 = wb.create_sheet("Hoja 1")
    
    # Headers
    headers = ['No', 'Año', 'Número Sección', 'Título Sección', 'Trabajos realizados', 'Cantidad', 'Unidad']
    ws1.append(headers)
    
    # Style headers
    for cell in ws1[1]:
        cell.fill = header_fill
        cell.font = header_font
        cell.alignment = Alignment(horizontal="center", vertical="center")
        cell.border = border
    
    # Add data
    seq_num = 1
    for section in sections:
        section_num = section['numero']
        section_title = section['titulo']
        summary_data = section.get('summary', [])
        
        if summary_data:
            # Add a row for each work item in the section summary
            for item in summary_data:
                trabajo_name = item.get('Trabajos realizados', '')
                
                # Match with RESUMEN TOTAL to get Cantidad and Unidad
                matched_data = match_work_item_with_resumen(trabajo_name, resumen_total)
                
                ws1.append([
                    seq_num,
                    year,
                    section_num,
                    section_title,
                    trabajo_name,
                    matched_data.get('Cantidad', ''),
                    matched_data.get('Unidad', '')
                ])
                seq_num += 1
        else:
            # If no summary data, still add section info
            ws1.append([
                seq_num,
                year,
                section_num,
                section_title,
                '',
                '',
                ''
            ])
            seq_num += 1
    
    # Auto-adjust column widths
    for column in ws1.columns:
        max_length = 0
        column_letter = column[0].column_letter
        for cell in column:
            try:
                if len(str(cell.value)) > max_length:
                    max_length = len(str(cell.value))
            except:
                pass
        adjusted_width = min(max_length + 2, 50)
        ws1.column_dimensions[column_letter].width = adjusted_width
    
    # Sheet 2: Provincias table
    ws2 = wb.create_sheet("Hoja 2")
    
    headers2 = ['No', 'Provincia', 'Intervención']
    ws2.append(headers2)
    
    # Style headers
    for cell in ws2[1]:
        cell.fill = header_fill
        cell.font = header_font
        cell.alignment = Alignment(horizontal="center", vertical="center")
        cell.border = border
    
    # Add provincias data
    for provincia in provincias_data:
        ws2.append([
            provincia.get('No', ''),
            provincia.get('Provincia', ''),
            provincia.get('Intervención', '')
        ])
    
    # Auto-adjust column widths
    for column in ws2.columns:
        max_length = 0
        column_letter = column[0].column_letter
        for cell in column:
            try:
                if len(str(cell.value)) > max_length:
                    max_length = len(str(cell.value))
            except:
                pass
        adjusted_width = min(max_length + 2, 50)
        ws2.column_dimensions[column_letter].width = adjusted_width
    
    # Save Excel file
    excel_path = 'Resumen trabajos.xlsx'
    wb.save(excel_path)
    print(f"✓ Excel file created: {excel_path}")
    
    # Also create TR_011221_DGOMV_extracted files with same structure
    excel_path2 = 'TR_011221_DGOMV_extracted.xlsx'
    wb.save(excel_path2)
    print(f"✓ Excel file created: {excel_path2}")
    
    # Create CSV files
    # CSV 1: Hoja 1 data
    hoja1_data = []
    seq_num = 1
    for section in sections:
        section_num = section['numero']
        section_title = section['titulo']
        summary_data = section.get('summary', [])
        
        if summary_data:
            for item in summary_data:
                trabajo_name = item.get('Trabajos realizados', '')
                matched_data = match_work_item_with_resumen(trabajo_name, resumen_total)
                
                hoja1_data.append({
                    'No': seq_num,
                    'Año': year,
                    'Número Sección': section_num,
                    'Título Sección': section_title,
                    'Trabajos realizados': trabajo_name,
                    'Cantidad': matched_data.get('Cantidad', ''),
                    'Unidad': matched_data.get('Unidad', '')
                })
                seq_num += 1
        else:
            hoja1_data.append({
                'No': seq_num,
                'Año': year,
                'Número Sección': section_num,
                'Título Sección': section_title,
                'Trabajos realizados': '',
                'Cantidad': '',
                'Unidad': ''
            })
            seq_num += 1
    
    if hoja1_data:
        df1 = pd.DataFrame(hoja1_data)
        csv1_path = 'Resumen trabajos_Hoja1.csv'
        df1.to_csv(csv1_path, index=False, encoding='utf-8-sig')
        print(f"✓ CSV file created: {csv1_path}")
        
        # Also create TR_011221_DGOMV_extracted CSV
        csv1_path2 = 'TR_011221_DGOMV_extracted_Hoja1.csv'
        df1.to_csv(csv1_path2, index=False, encoding='utf-8-sig')
        print(f"✓ CSV file created: {csv1_path2}")
    
    # CSV 2: Hoja 2 data
    if provincias_data:
        df2 = pd.DataFrame(provincias_data)
        csv2_path = 'Resumen trabajos_Hoja2.csv'
        df2.to_csv(csv2_path, index=False, encoding='utf-8-sig')
        print(f"✓ CSV file created: {csv2_path}")
        
        # Also create TR_011221_DGOMV_extracted CSV
        csv2_path2 = 'TR_011221_DGOMV_extracted_Hoja2.csv'
        df2.to_csv(csv2_path2, index=False, encoding='utf-8-sig')
        print(f"✓ CSV file created: {csv2_path2}")

def main():
    # Process TR_011221_DGOMV.pdf
    pdf_path = Path('TR_011221_DGOMV.pdf')
    
    if not pdf_path.exists():
        print(f"PDF file not found: {pdf_path}")
        return
    
    print(f"Processing: {pdf_path.name}")
    
    # Parse filename
    initial_month, end_month, year = parse_filename(pdf_path.name)
    if not year:
        print("Could not parse year from filename")
        return
    
    print(f"Year: {year}")
    
    # Extract data from PDF
    print("\nExtracting data from PDF...")
    with pdfplumber.open(pdf_path) as pdf:
        print(f"  Total pages: {len(pdf.pages)}")
        
        # Extract Provincias table from page 4
        print("  Extracting Provincias table from page 4...")
        provincias_data = extract_provincias_table(pdf)
        print(f"    Found {len(provincias_data)} provincias")
        
        # Extract sections starting from page 5
        print("  Extracting sections from page 5 onwards...")
        sections = extract_sections_with_summaries(pdf)
        print(f"    Found {len(sections)} sections")
        for section in sections:
            print(f"      Section {section['numero']}: {section['titulo']} - {len(section.get('summary', []))} summary items")
        
        # Extract RESUMEN TOTAL (for reference, not used in new structure)
        print("  Extracting RESUMEN TOTAL...")
        resumen_total = extract_resumen_total(pdf)
        print(f"    Found {len(resumen_total)} items")
    
    # Create the new file structure
    print("\nCreating 'Resumen trabajos' files...")
    create_resumen_trabajos_file(pdf_path, year, sections, provincias_data, resumen_total)
    
    print("\n" + "="*60)
    print("Extraction complete!")
    print("="*60)

if __name__ == '__main__':
    main()

