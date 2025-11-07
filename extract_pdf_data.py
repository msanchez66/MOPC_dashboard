import pdfplumber
import pandas as pd
import re
from pathlib import Path
from openpyxl import Workbook
from openpyxl.styles import Font, Alignment, PatternFill, Border, Side
from collections import defaultdict
import warnings
warnings.filterwarnings('ignore')

def parse_filename(filename):
    """Extract date information from filename"""
    match = re.search(r'TR_(\d{2})(\d{2})(\d{2})_DGOMV\.pdf', filename)
    if match:
        initial_month = match.group(1)
        end_month = match.group(2)
        year = '20' + match.group(3)
        return initial_month, end_month, year
    return None, None, None

def clean_number(value):
    """Convert string number to float, handling commas and dots"""
    if isinstance(value, (int, float)):
        return float(value)
    if isinstance(value, str):
        # Remove spaces
        value = value.replace(' ', '').strip()
        
        # Handle different number formats
        # Format 1: "6,950.59" (comma as thousands, dot as decimal)
        # Format 2: "6.950,59" (dot as thousands, comma as decimal)
        # Format 3: "6950.59" (no thousands separator)
        
        # Check if both comma and dot exist
        has_comma = ',' in value
        has_dot = '.' in value
        
        if has_comma and has_dot:
            # Determine which is thousands and which is decimal
            comma_pos = value.rfind(',')
            dot_pos = value.rfind('.')
            
            if comma_pos > dot_pos:
                # Format: "6.950,59" - dot is thousands, comma is decimal
                value = value.replace('.', '').replace(',', '.')
            else:
                # Format: "6,950.59" - comma is thousands, dot is decimal
                value = value.replace(',', '')
        elif has_comma:
            # Only comma - could be thousands or decimal
            # If there are multiple commas or comma is far from end, it's thousands
            if value.count(',') > 1 or (len(value) - value.rfind(',')) > 3:
                value = value.replace(',', '')  # Thousands separator
            else:
                value = value.replace(',', '.')  # Decimal separator
        elif has_dot:
            # Only dot - could be thousands or decimal
            # If there are multiple dots or dot is far from end, it's thousands
            if value.count('.') > 1 or (len(value) - value.rfind('.')) > 3:
                value = value.replace('.', '')  # Thousands separator
        
        # Extract number
        match = re.search(r'(\d+\.?\d*)', value)
        if match:
            return float(match.group(1))
    return 0.0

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

def extract_summary_table(pdf):
    """Extract the RESUMEN TOTAL table from page 3"""
    summary_items = []
    
    # Look for the summary table (usually on page 3)
    for page_num in [2, 3, 4]:
        if page_num > len(pdf.pages):
            continue
        
        page = pdf.pages[page_num - 1]
        tables = page.extract_tables()
        
        for table in tables:
            if not table or len(table) < 2:
                continue
            
            # Look for table with "TOTALIDAD" or "RESUMEN" in header
            header_text = ' '.join([str(cell) for cell in (table[0] if table else [])]).upper()
            
            if 'TOTALIDAD' in header_text or ('RESUMEN' in header_text and 'TOTAL' in header_text):
                # This is likely the summary table
                # The table structure is usually: Description | Quantity | Unit (3 columns)
                # Skip header row
                for row in table[1:]:
                    if not row:
                        continue
                    
                    # Clean row data
                    row_data = [str(cell).strip() if cell else '' for cell in row]
                    
                    # Filter out empty cells
                    row_data = [cell for cell in row_data if cell]
                    
                    if len(row_data) < 2:
                        continue
                    
                    # Try to extract: Description, Quantity, Unit
                    description = ''
                    quantity = ''
                    unit = ''
                    
                    # If we have 3 columns, use them directly
                    if len(row_data) >= 3:
                        description = row_data[0]
                        quantity = row_data[1]
                        unit = normalize_unit(row_data[2]) if len(row_data) > 2 else ''
                    else:
                        # Parse mixed content
                        for i, cell in enumerate(row_data):
                            if not cell:
                                continue
                            
                            # Check if it's a number
                            num_match = re.search(r'(\d{1,3}(?:[.,]\d{3})*(?:[.,]\d+)?)', cell)
                            if num_match and not quantity:
                                quantity = num_match.group(1)
                            
                            # Check if it's a unit
                            elif cell.upper() in ['M', 'M²', 'M2', 'M³', 'M3', 'KM', 'UN', 'UND', 'UNIDAD', 'UNIDADES', 'MT', 'MTS']:
                                unit = normalize_unit(cell)
                            
                            # Otherwise, likely description
                            elif not num_match and cell.upper() not in ['M', 'M²', 'M2', 'M³', 'M3', 'KM', 'UN', 'UND']:
                                if description:
                                    description += ' ' + cell
                                else:
                                    description = cell
                    
                    # Only add if we have meaningful data
                    if description.strip() or quantity:
                        summary_items.append({
                            'Item': description.strip(),
                            'Cantidad': quantity,
                            'Unidad': unit
                        })
    
    return summary_items

def extract_sections(pdf):
    """Extract data from numbered sections (1, 2, 3, etc.)"""
    sections_dict = {}  # Use dict to avoid duplicates
    current_section = None
    
    # Known section keywords to identify real sections
    section_keywords = ['TRABAJOS', 'TRABAJO', 'BRIGADA', 'BRIGADAS', 'OPERATIVO', 'OPERATIVOS', 
                       'PROYECTO', 'PROYECTOS', 'PROVINCIA', 'PROVINCIAS']
    
    # Skip index page (usually page 2)
    skip_pages = [1, 2]
    
    for page_num, page in enumerate(pdf.pages, 1):
        if page_num in skip_pages:
            continue
            
        text = page.extract_text()
        if not text:
            continue
        
        # Extract tables from this page
        tables = page.extract_tables()
        
        # Look for section headers in text
        lines = text.split('\n')
        for i, line in enumerate(lines):
            line_clean = line.strip()
            
            # Check for numbered section header - must start with number, have period/space, and contain section keywords
            # Pattern: "1. TRABAJOS..." or "2 Trabajos..." etc.
            section_match = re.match(r'^(\d+)[.\s]+(.+)$', line_clean)
            if section_match:
                section_num = section_match.group(1)
                section_title = section_match.group(2).strip()
                
                # Only accept if it contains section keywords and is reasonably long
                title_upper = section_title.upper()
                has_keyword = any(keyword in title_upper for keyword in section_keywords)
                is_reasonable_length = 10 <= len(section_title) <= 150
                
                # Skip if it's a subsection (contains another number with period like "1.1")
                has_subsection = re.search(r'\d+\.\d+', section_title)
                
                # Skip if it's just a number or very short
                if has_keyword and is_reasonable_length and not has_subsection:
                    # Check if this is a new main section (number 1-20)
                    if 1 <= int(section_num) <= 20:
                        # If we already have this section, update it (keep the one with more tables)
                        if section_num in sections_dict:
                            # Merge tables
                            existing_tables = sections_dict[section_num]['tables']
                            new_tables = [(page_num, table) for table in tables] if tables else []
                            sections_dict[section_num]['tables'].extend(new_tables)
                        else:
                            # Create new section
                            sections_dict[section_num] = {
                                'numero': section_num,
                                'titulo': section_title,
                                'page_start': page_num,
                                'tables': [(page_num, table) for table in tables] if tables else []
                            }
                        current_section = sections_dict[section_num]
            
            # Store tables for current section
            if current_section and tables:
                # Only add tables once per page
                if not current_section['tables'] or current_section['tables'][-1][0] != page_num:
                    current_section['tables'].extend([(page_num, table) for table in tables])
    
    # Convert dict to list, sorted by section number
    sections = [sections_dict[key] for key in sorted(sections_dict.keys(), key=int)]
    
    return sections

def process_table_row(row, section_num, page_num, table_header=None, zona_incidencia_value=None):
    """Process a table row and extract structured data"""
    if not row or len(row) < 2:
        return None
    
    row_data = [str(cell).strip() if cell else '' for cell in row]
    
    # Remove empty cells but keep track of original positions
    non_empty_data = [(i, cell) for i, cell in enumerate(row_data) if cell]
    
    if len(non_empty_data) < 2:
        return None
    
    result = {
        'Capitulo': section_num,
        'Pagina': page_num
    }
    
    # Find ZONA DE INCIDENCIA column index from header (for skipping during inference)
    zona_incidencia_col_idx = None
    if table_header:
        for i, header_cell in enumerate(table_header):
            if header_cell and 'ZONA' in str(header_cell).upper():
                zona_incidencia_col_idx = i
                break
    
    # Use the zona_incidencia_value passed from caller (which handles carry-forward)
    current_zona_incidencia = zona_incidencia_value if zona_incidencia_value else ''
    
    # Try to identify columns based on header first
    cantidad_col_idx = None
    unidad_col_idx = None
    trabajo_col_idx = None
    
    if table_header:
        for i, header_cell in enumerate(table_header):
            if not header_cell:
                continue
            header_upper = str(header_cell).upper()
            if 'CANTIDAD' in header_upper:
                cantidad_col_idx = i
            elif 'UNIDAD' in header_upper:
                unidad_col_idx = i
            elif 'TRABAJO' in header_upper or 'LABOR' in header_upper or 'ACTIVIDAD' in header_upper:
                trabajo_col_idx = i
    
    # Extract data based on column positions
    cantidad = ''
    unidad = ''
    item = ''
    
    # Get cantidad from specific column if identified
    if cantidad_col_idx is not None and cantidad_col_idx < len(row):
        cantidad_cell = str(row[cantidad_col_idx]).strip() if row[cantidad_col_idx] else ''
        # Extract number from cantidad column (should be a pure number)
        cantidad_match = re.search(r'(\d{1,3}(?:[.,]\d{3})*(?:[.,]\d+)?)', cantidad_cell)
        if cantidad_match:
            cantidad = cantidad_match.group(1)
    
    # Get unidad from specific column if identified
    if unidad_col_idx is not None and unidad_col_idx < len(row):
        unidad_cell = str(row[unidad_col_idx]).strip() if row[unidad_col_idx] else ''
        unidad = normalize_unit(unidad_cell)
    
    # Get trabajo/item from specific column if identified
    if trabajo_col_idx is not None and trabajo_col_idx < len(row):
        item = str(row[trabajo_col_idx]).strip() if row[trabajo_col_idx] else ''
    
    # If columns not identified by header, try to infer from content
    if not cantidad or not item:
        # Look for cells that are clearly numbers (quantity-like)
        for i, cell in enumerate(row_data):
            if not cell:
                continue
            
            # Skip ZONA DE INCIDENCIA column when inferring
            if i == zona_incidencia_col_idx:
                continue
            
            cell_upper = cell.upper()
            
            # Check if it's a unit
            if cell_upper in ['M', 'M²', 'M2', 'M³', 'M3', 'KM', 'UN', 'UND', 'UNIDAD', 'UNIDADES', 'MT', 'MTS']:
                if not unidad:
                    unidad = normalize_unit(cell)
                continue
            
            # Check if it's a pure number (quantity) - must be mostly numeric
            # Avoid numbers that are part of street names (like "27 de Febrero")
            num_match = re.search(r'^(\d{1,3}(?:[.,]\d{3})*(?:[.,]\d+)?)$', cell)
            if num_match and not cantidad:
                # Only use if it's a standalone number, not part of text
                cantidad = num_match.group(1)
                continue
            
            # Check if it contains a number but also text - might be quantity with unit
            num_with_text = re.search(r'(\d{1,3}(?:[.,]\d{3})*(?:[.,]\d+)?)\s*([kmKMmM²²³³unUNundUND]+)', cell, re.IGNORECASE)
            if num_with_text and not cantidad:
                cantidad = num_with_text.group(1)
                if not unidad:
                    unidad = normalize_unit(num_with_text.group(2))
                continue
            
            # Otherwise, it's likely description/item
            if not item and not any(word in cell_upper for word in ['ZONA', 'CORREDOR', 'PUNTO', 'KM']):
                if item:
                    item += ' ' + cell
                else:
                    item = cell
    
    # If still no item, use first non-empty cell that's not a number and not ZONA column
    if not item:
        for i, cell in enumerate(row_data):
            if i == zona_incidencia_col_idx:
                continue
            if cell and not re.match(r'^\d+[.,]?\d*$', cell):
                item = cell
                break
    
    result['Item'] = item
    result['Cantidad'] = cantidad
    result['Unidad'] = unidad
    # Lugar will be set by the caller based on zona_incidencia_value parameter
    result['Lugar'] = current_zona_incidencia if current_zona_incidencia else 'N/A'
    
    # Only return if we have meaningful data
    if result['Item'] or result['Cantidad']:
        return result
    
    return None

def process_section_tables(section):
    """Process all tables in a section"""
    details = []
    
    for page_num, table in section['tables']:
        if not table or len(table) < 1:
            continue
        
        # Skip very small tables (likely formatting)
        if len(table) < 2:
            continue
        
        # Get table header
        table_header = table[0] if table else []
        
        # Check if this is a summary table or detail table
        header = ' '.join([str(cell) for cell in table_header if cell]).upper()
        
        is_summary = 'RESUMEN' in header
        is_detail = any(word in header for word in ['ZONA', 'CORREDOR', 'PUNTO', 'TRAMO', 'PROVINCIA', 'MUNICIPIO', 'INCidencia'])
        
        # Find ZONA DE INCIDENCIA column index
        zona_incidencia_col_idx = None
        if table_header:
            for i, header_cell in enumerate(table_header):
                if header_cell and 'ZONA' in str(header_cell).upper():
                    zona_incidencia_col_idx = i
                    break
        
        # Track the last seen ZONA DE INCIDENCIA value (carry forward when empty)
        last_zona_incidencia = None
        
        # Process rows - each row will extract its own ZONA DE INCIDENCIA value
        for row_idx, row in enumerate(table[1:], start=1):
            # Get ZONA DE INCIDENCIA value for this row
            current_zona_incidencia = None
            if zona_incidencia_col_idx is not None and zona_incidencia_col_idx < len(row):
                zona_cell = row[zona_incidencia_col_idx] if row[zona_incidencia_col_idx] else None
                if zona_cell:
                    zona_value = str(zona_cell).strip()
                    if zona_value:  # If not empty
                        current_zona_incidencia = zona_value
                        last_zona_incidencia = zona_value  # Update last seen value
            
            # If this row doesn't have a ZONA value, use the last seen one
            if current_zona_incidencia is None:
                current_zona_incidencia = last_zona_incidencia
            
            processed = process_table_row(row, section['numero'], page_num, table_header, current_zona_incidencia)
            if processed:
                processed['Tipo'] = 'RESUMEN' if is_summary else ('DETALLE' if is_detail else 'OTRO')
                # Set Lugar to the current zona (which may be carried forward)
                if current_zona_incidencia:
                    processed['Lugar'] = current_zona_incidencia
                details.append(processed)
    
    return details

def validate_sums(summary_data, section_details):
    """Validate that sum of individual works matches RESUMEN TOTAL"""
    validation_results = []
    
    # Group by unit
    summary_by_unit = defaultdict(float)
    details_by_unit = defaultdict(float)
    
    # Process summary
    for item in summary_data:
        unit = item.get('Unidad', '')
        cantidad = clean_number(item.get('Cantidad', 0))
        if cantidad > 0:
            summary_by_unit[unit] += cantidad
    
    # Process section details (only detail rows, not summary rows)
    for section_num, details in section_details.items():
        for detail in details:
            if detail.get('Tipo') == 'DETALLE':  # Only count detail rows
                unit = detail.get('Unidad', '')
                cantidad = clean_number(detail.get('Cantidad', 0))
                if cantidad > 0:
                    details_by_unit[unit] += cantidad
    
    # Compare
    all_units = set(summary_by_unit.keys()) | set(details_by_unit.keys())
    
    for unit in sorted(all_units):
        summary_total = summary_by_unit.get(unit, 0)
        details_total = details_by_unit.get(unit, 0)
        difference = abs(summary_total - details_total)
        percentage_diff = (difference / summary_total * 100) if summary_total > 0 else 0
        
        validation_results.append({
            'Unidad': unit or '(Sin unidad)',
            'Total RESUMEN': summary_total,
            'Total Detalles': details_total,
            'Diferencia': difference,
            'Diferencia %': f'{percentage_diff:.2f}%',
            'Estado': 'OK' if percentage_diff < 5 else 'REVISAR'  # 5% tolerance
        })
    
    return validation_results

def extract_dates_from_filename(filename_base):
    """Extract start and end dates from filename like TR_010824_DGOMV_extracted"""
    # Extract the 6-digit part (e.g., 010824)
    match = re.search(r'TR_(\d{6})_', filename_base)
    if match:
        digits = match.group(1)
        start_month = digits[0:2]
        end_month = digits[2:4]
        year = digits[4:6]
        start_date = f"{start_month}/{year}"
        end_date = f"{end_month}/{year}"
        return start_date, end_date
    return None, None

def clean_section_title(title):
    """Remove common prefixes and convert to lowercase"""
    if not title:
        return title
    
    title = str(title).strip()
    
    # Remove common prefixes
    prefixes = [
        'TRABAJOS REALIZADOS POR ',
        'TRABAJOS REALIZADOS EN ',
        'TRABAJOS DE ',
        'TRABAJOS REALIZADOS ',
        'TRABAJOS '
    ]
    
    for prefix in prefixes:
        if title.upper().startswith(prefix.upper()):
            title = title[len(prefix):].strip()
            break
    
    # Convert to lowercase
    return title.lower()

def items_are_similar(item1, item2, max_diff=3):
    """Check if two items are similar (differ by at most max_diff characters)"""
    if not item1 or not item2:
        return False
    
    item1_clean = str(item1).strip().lower().rstrip('.')
    item2_clean = str(item2).strip().lower().rstrip('.')
    
    # If they're exactly the same after cleaning, they're similar
    if item1_clean == item2_clean:
        return True
    
    # Calculate Levenshtein distance (edit distance)
    def levenshtein_distance(s1, s2):
        if len(s1) < len(s2):
            return levenshtein_distance(s2, s1)
        
        if len(s2) == 0:
            return len(s1)
        
        previous_row = range(len(s2) + 1)
        for i, c1 in enumerate(s1):
            current_row = [i + 1]
            for j, c2 in enumerate(s2):
                insertions = previous_row[j + 1] + 1
                deletions = current_row[j] + 1
                substitutions = previous_row[j] + (c1 != c2)
                current_row.append(min(insertions, deletions, substitutions))
            previous_row = current_row
        
        return previous_row[-1]
    
    distance = levenshtein_distance(item1_clean, item2_clean)
    return distance <= max_diff

def fix_joined_words(item):
    """Fix items where words are incorrectly joined together"""
    if not item:
        return item
    
    item = str(item).strip()
    
    # Dictionary of fixes
    fixes = {
        'Areas deportivaspintura': 'Areas deportivas pintura',
        'Construcciónbordillos.': 'Construcción bordillos.',
        'Demoliciónde aceras.': 'Demolición de aceras.',
        'Demoliciónde contén.': 'Demolición de contén.',
        'Líneasdiscuntinuas': 'Líneas discontinuas',
        'Pañeteencuneta': 'Pañete en cuneta',
        'Pinturaenbordillo.': 'Pintura en bordillo.',
        'Puentespintura.': 'Puentes pintura.',
        'Resanede acera.': 'Resane de acera.',
        'Resanede contén.': 'Resane de contén.',
        'Resanede murosnew jersey.': 'Resane de muros New Jersey.',
        'Señalizacioneshorizontals.': 'Señalizaciones horizontales.',
    }
    
    # Also handle case-insensitive and with/without dots
    item_lower = item.lower()
    for wrong, correct in fixes.items():
        wrong_lower = wrong.lower().rstrip('.')
        if item_lower.startswith(wrong_lower) or wrong_lower in item_lower:
            # Preserve original case and punctuation
            if item.endswith('.'):
                return correct.rstrip('.') + '.'
            return correct.rstrip('.')
    
    # Also try pattern-based fixes
    # Fix "de" joined to previous word
    item = re.sub(r'([a-záéíóúñ])(de|en|por|las|los|la|el)\s+', r'\1 \2 ', item, flags=re.IGNORECASE)
    item = re.sub(r'([a-záéíóúñ])(de|en|por|las|los|la|el)$', r'\1 \2', item, flags=re.IGNORECASE)
    
    # Fix common patterns
    item = re.sub(r'(\w+)(pintura|bordillo|acera|contén|cuneta)', r'\1 \2', item, flags=re.IGNORECASE)
    item = re.sub(r'(discuntinuas)', r'discontinuas', item, flags=re.IGNORECASE)
    item = re.sub(r'(horizontals)', r'horizontales', item, flags=re.IGNORECASE)
    item = re.sub(r'(murosnew jersey)', r'muros New Jersey', item, flags=re.IGNORECASE)
    item = re.sub(r'(deportivas)(pintura)', r'deportivas \2', item, flags=re.IGNORECASE)
    
    return item.strip()

def find_similar_item_group(item, items_dict):
    """Find if an item belongs to an existing group of similar items"""
    # First fix joined words
    item_fixed = fix_joined_words(item)
    item_clean = str(item_fixed).strip().lower().rstrip('.')
    
    for existing_item in items_dict.keys():
        existing_fixed = fix_joined_words(existing_item)
        existing_clean = str(existing_fixed).strip().lower().rstrip('.')
        
        if items_are_similar(item_fixed, existing_fixed, max_diff=3):
            return existing_item
    
    return None

def create_excel_file(summary_data, sections, section_details_dict, validation_results, filename_base):
    """Create comprehensive Excel file"""
    wb = Workbook()
    wb.remove(wb.active)
    
    # Extract dates from filename
    start_date, end_date = extract_dates_from_filename(filename_base)
    
    # Styles
    header_fill = PatternFill(start_color="366092", end_color="366092", fill_type="solid")
    header_font = Font(bold=True, color="FFFFFF", size=11)
    border = Border(
        left=Side(style='thin'),
        right=Side(style='thin'),
        top=Side(style='thin'),
        bottom=Side(style='thin')
    )
    
    # Sheet 1: RESUMEN REPORTADO (renamed from RESUMEN TOTAL)
    ws_summary = wb.create_sheet("RESUMEN REPORTADO")
    ws_summary.append(['Item', 'Cantidad Ejecutada', 'Unidad'])
    
    for cell in ws_summary[1]:
        cell.fill = header_fill
        cell.font = header_font
        cell.alignment = Alignment(horizontal="center", vertical="center")
        cell.border = border
    
    for item in summary_data:
        # Convert Cantidad to number
        cantidad = item.get('Cantidad', '')
        cantidad_num = None
        if cantidad:
            try:
                cantidad_clean = str(cantidad).replace(',', '').replace(' ', '')
                cantidad_num = float(cantidad_clean) if cantidad_clean else None
            except:
                cantidad_num = None
        
        # Fix joined words in item name
        item_name = fix_joined_words(item.get('Item', ''))
        
        row = [
            item_name,
            cantidad_num if cantidad_num is not None else cantidad,  # Use number if available
            item.get('Unidad', '')
        ]
        ws_summary.append(row)
    
    # Auto-adjust column widths
    for column in ws_summary.columns:
        max_length = 0
        column_letter = column[0].column_letter
        for cell in column:
            try:
                if len(str(cell.value)) > max_length:
                    max_length = len(str(cell.value))
            except:
                pass
        adjusted_width = min(max_length + 2, 50)
        ws_summary.column_dimensions[column_letter].width = adjusted_width
    
    # Sheet 2: All Details (with Start_date and End_date)
    ws_details = wb.create_sheet("DETALLES COMPLETOS")
    ws_details.append(['Sección', 'Start_date', 'End_date', 'Título Sección', 'Tipo', 'Lugar', 'Item', 'Cantidad', 'Unidad', 'Página', 'Total', 'Observaciones'])
    
    for cell in ws_details[1]:
        cell.fill = header_fill
        cell.font = header_font
        cell.alignment = Alignment(horizontal="center", vertical="center")
        cell.border = border
    
    for section in sections:
        section_num = section['numero']
        section_title = section['titulo']
        details = section_details_dict.get(section_num, [])
        
        for detail in details:
            # Convert Cantidad to number if possible
            cantidad = detail.get('Cantidad', '')
            cantidad_num = None
            if cantidad:
                try:
                    # Clean and convert to number
                    cantidad_clean = str(cantidad).replace(',', '').replace(' ', '')
                    cantidad_num = float(cantidad_clean) if cantidad_clean else None
                except:
                    cantidad_num = None
            
            # Fix joined words in item name
            item_name = fix_joined_words(detail.get('Item', ''))
            
            row = [
                section_num,
                start_date if start_date else '',
                end_date if end_date else '',
                section_title,
                detail.get('Tipo', ''),
                detail.get('Lugar', 'N/A'),
                item_name,
                cantidad_num if cantidad_num is not None else cantidad,  # Use number if available
                detail.get('Unidad', ''),
                detail.get('Pagina', ''),
                '',  # Total column (empty for now)
                ''   # Observaciones
            ]
            ws_details.append(row)
    
    # Auto-adjust column widths
    for column in ws_details.columns:
        max_length = 0
        column_letter = column[0].column_letter
        for cell in column:
            try:
                if len(str(cell.value)) > max_length:
                    max_length = len(str(cell.value))
            except:
                pass
        adjusted_width = min(max_length + 2, 50)
        ws_details.column_dimensions[column_letter].width = adjusted_width
    
    # Sheet 3: Copy of DETALLES COMPLETOS called RESUMENES
    # Copy the sheet
    ws_resumenes = wb.copy_worksheet(ws_details)
    ws_resumenes.title = "RESUMENES"
    
    # Remove rows where Tipo = "DETALLE"
    rows_to_delete = []
    for row_idx in range(2, ws_resumenes.max_row + 1):  # Start from row 2 (skip header)
        tipo_cell = ws_resumenes.cell(row=row_idx, column=5)  # Tipo is column 5
        if tipo_cell.value == 'DETALLE':
            rows_to_delete.append(row_idx)
    
    # Delete rows in reverse order to maintain indices
    for row_idx in reversed(rows_to_delete):
        ws_resumenes.delete_rows(row_idx)
    
    # Auto-adjust column widths for RESUMENES
    for column in ws_resumenes.columns:
        max_length = 0
        column_letter = column[0].column_letter
        for cell in column:
            try:
                if len(str(cell.value)) > max_length:
                    max_length = len(str(cell.value))
            except:
                pass
        adjusted_width = min(max_length + 2, 50)
        ws_resumenes.column_dimensions[column_letter].width = adjusted_width
    
    # Sheet 4: Copy of RESUMENES called ACTIVIDADES
    ws_actividades = wb.copy_worksheet(ws_resumenes)
    ws_actividades.title = "ACTIVIDADES"
    
    # Clear ACTIVIDADES sheet and create new structure
    ws_actividades.delete_rows(1, ws_actividades.max_row)
    
    # Get unique section titles (Título Sección) from RESUMENES data
    unique_section_titles = []
    seen_titles = set()
    for section in sections:
        title = section['titulo']
        if title not in seen_titles:
            unique_section_titles.append(title)
            seen_titles.add(title)
    
    # Clean section titles for column headers
    cleaned_section_titles = [clean_section_title(title) for title in unique_section_titles]
    
    # Create header row for ACTIVIDADES
    actividades_headers = ['Number', 'Sección', 'Start_date', 'End_date', 'Item', 'Unidad']
    actividades_headers.extend(cleaned_section_titles)  # Add cleaned section titles as columns
    actividades_headers.append('Cantidad')
    ws_actividades.append(actividades_headers)
    
    # Style headers
    for cell in ws_actividades[1]:
        cell.fill = header_fill
        cell.font = header_font
        cell.alignment = Alignment(horizontal="center", vertical="center")
        cell.border = border
    
    # Group data by Item (merging similar items)
    # Structure: {item: {section_title: cantidad, unidad: unit, section_num: num}}
    items_data = defaultdict(lambda: {'section_titles': defaultdict(float), 'unidad': '', 'section_num': ''})
    
    # Map original section titles to cleaned titles
    title_mapping = {orig: clean_section_title(orig) for orig in unique_section_titles}
    
    for section in sections:
        section_num = section['numero']
        section_title = section['titulo']
        cleaned_title = clean_section_title(section_title)
        details = section_details_dict.get(section_num, [])
        
        for detail in details:
            if detail.get('Tipo') == 'RESUMEN':  # Only RESUMEN rows
                item = detail.get('Item', '').strip()
                if not item:
                    continue
                
                cantidad = detail.get('Cantidad', '')
                cantidad_num = 0
                if cantidad:
                    try:
                        cantidad_clean = str(cantidad).replace(',', '').replace(' ', '')
                        cantidad_num = float(cantidad_clean) if cantidad_clean else 0
                    except:
                        cantidad_num = 0
                
                unidad = detail.get('Unidad', '')
                
                # Fix joined words in item name
                item = fix_joined_words(item)
                
                # Check if this item is similar to an existing item
                similar_item = find_similar_item_group(item, items_data)
                if similar_item:
                    # Merge with existing similar item
                    item_to_use = similar_item
                else:
                    # New unique item
                    item_to_use = item
                
                # Store data by item (using the canonical item name)
                if item_to_use not in items_data or not items_data[item_to_use]['unidad']:
                    items_data[item_to_use]['unidad'] = unidad
                    items_data[item_to_use]['section_num'] = section_num
                
                # Add cantidad to the appropriate section title column (using cleaned title)
                items_data[item_to_use]['section_titles'][cleaned_title] += cantidad_num
    
    # Create rows for ACTIVIDADES - one row per unique Item
    seq_num = 1
    for item in sorted(items_data.keys()):
        item_data = items_data[item]
        
        # Create row: Number, Sección, Start_date, End_date, Item, Unidad, then section title columns, then Cantidad
        row = [
            seq_num,
            item_data['section_num'],
            start_date if start_date else '',
            end_date if end_date else '',
            item,
            item_data['unidad']
        ]
        
        # Add values for each cleaned section title column
        total_cantidad = 0
        for cleaned_title in cleaned_section_titles:
            value = item_data['section_titles'].get(cleaned_title, 0)
            if value > 0:
                row.append(value)
                total_cantidad += value
            else:
                row.append('')  # Empty for section titles without this item
        
        row.append(total_cantidad)
        
        ws_actividades.append(row)
        seq_num += 1
    
    # Auto-adjust column widths for ACTIVIDADES
    for column in ws_actividades.columns:
        max_length = 0
        column_letter = column[0].column_letter
        for cell in column:
            try:
                if len(str(cell.value)) > max_length:
                    max_length = len(str(cell.value))
            except:
                pass
        adjusted_width = min(max_length + 2, 50)
        ws_actividades.column_dimensions[column_letter].width = adjusted_width
    
    # Sheet 5: Summary by Section
    # This sheet shows the total quantities by section and unit type.
    # It aggregates all detail rows from each section and groups them by unit (KM, M², UN, etc.)
    # Useful for seeing the overall totals per section without looking at individual detail rows.
    ws_sections = wb.create_sheet("RESUMEN POR SECCION")
    ws_sections.append(['Sección', 'Título', 'Cantidad Total', 'Unidad'])
    
    for cell in ws_sections[1]:
        cell.fill = header_fill
        cell.font = header_font
        cell.alignment = Alignment(horizontal="center", vertical="center")
        cell.border = border
    
    # Calculate totals by section and unit
    section_totals = defaultdict(lambda: defaultdict(float))
    for section_num, details in section_details_dict.items():
        for detail in details:
            if detail.get('Tipo') == 'DETALLE':  # Only count detail rows
                unit = detail.get('Unidad', '')
                cantidad = clean_number(detail.get('Cantidad', 0))
                if cantidad > 0:
                    section_totals[section_num][unit] += cantidad
    
    for section in sections:
        section_num = section['numero']
        section_title = section['titulo']
        totals = section_totals.get(section_num, {})
        
        if totals:
            for unit, total in sorted(totals.items()):
                ws_sections.append([
                    section_num,
                    section_title,
                    total,
                    unit
                ])
        else:
            ws_sections.append([
                section_num,
                section_title,
                0,
                ''
            ])
    
    # Auto-adjust column widths
    for column in ws_sections.columns:
        max_length = 0
        column_letter = column[0].column_letter
        for cell in column:
            try:
                if len(str(cell.value)) > max_length:
                    max_length = len(str(cell.value))
            except:
                pass
        adjusted_width = min(max_length + 2, 50)
        ws_sections.column_dimensions[column_letter].width = adjusted_width
    
    # Sheet 6: Validation (moved to end)
    ws_validation = wb.create_sheet("VALIDACION")
    ws_validation.append(['Unidad', 'Total RESUMEN', 'Total Detalles', 'Diferencia', 'Diferencia %', 'Estado'])
    
    for cell in ws_validation[1]:
        cell.fill = header_fill
        cell.font = header_font
        cell.alignment = Alignment(horizontal="center", vertical="center")
        cell.border = border
    
    for result in validation_results:
        row = [
            result['Unidad'],
            result['Total RESUMEN'],
            result['Total Detalles'],
            result['Diferencia'],
            result['Diferencia %'],
            result['Estado']
        ]
        ws_validation.append(row)
        
        # Color code the status
        if result['Estado'] == 'REVISAR':
            for cell in ws_validation[ws_validation.max_row]:
                cell.fill = PatternFill(start_color="FFC7CE", end_color="FFC7CE", fill_type="solid")
    
    # Auto-adjust column widths
    for column in ws_validation.columns:
        max_length = 0
        column_letter = column[0].column_letter
        for cell in column:
            try:
                if len(str(cell.value)) > max_length:
                    max_length = len(str(cell.value))
            except:
                pass
        adjusted_width = min(max_length + 2, 20)
        ws_validation.column_dimensions[column_letter].width = adjusted_width
    
    # Save Excel file
    excel_path = filename_base + '.xlsx'
    wb.save(excel_path)
    print(f"✓ Excel file created: {excel_path}")
    
    return section_details_dict

def create_csv_files(summary_data, section_details_dict, validation_results, filename_base):
    """Create CSV files"""
    
    # CSV 1: Summary
    if summary_data:
        df_summary = pd.DataFrame(summary_data)
        csv_summary_path = filename_base + '_resumen.csv'
        df_summary.to_csv(csv_summary_path, index=False, encoding='utf-8-sig')
        print(f"✓ CSV file created: {csv_summary_path}")
    
    # CSV 2: All Details
    all_details = []
    for section_num, details in section_details_dict.items():
        for detail in details:
            # Convert Cantidad to number for CSV
            cantidad = detail.get('Cantidad', '')
            if cantidad:
                try:
                    cantidad_clean = str(cantidad).replace(',', '').replace(' ', '')
                    detail['Cantidad'] = float(cantidad_clean) if cantidad_clean else cantidad
                except:
                    pass
            all_details.append(detail)
    
    if all_details:
        # Rename columns for CSV
        csv_data = []
        for detail in all_details:
            csv_data.append({
                'Capitulo': detail.get('Capitulo', ''),
                'Pagina': detail.get('Pagina', ''),
                'Item': detail.get('Item', ''),
                'Cantidad': detail.get('Cantidad', ''),
                'Unidad': detail.get('Unidad', ''),
                'Tipo': detail.get('Tipo', ''),
                'Lugar': detail.get('Lugar', 'N/A'),
                'Total': '',
                'Observaciones': ''
            })
        
        df_details = pd.DataFrame(csv_data)
        csv_details_path = filename_base + '_detalles.csv'
        df_details.to_csv(csv_details_path, index=False, encoding='utf-8-sig')
        print(f"✓ CSV file created: {csv_details_path}")
    
    # CSV 3: Validation
    if validation_results:
        df_validation = pd.DataFrame(validation_results)
        csv_validation_path = filename_base + '_validacion.csv'
        df_validation.to_csv(csv_validation_path, index=False, encoding='utf-8-sig')
        print(f"✓ CSV file created: {csv_validation_path}")

def process_pdf_file(pdf_path):
    """Process a single PDF file"""
    print(f"\n{'='*60}")
    print(f"Processing: {pdf_path.name}")
    print('='*60)
    
    # Parse filename
    initial_month, end_month, year = parse_filename(pdf_path.name)
    if initial_month and end_month and year:
        print(f"Period: Month {initial_month} to Month {end_month}, Year {year}")
    
    # Extract data from PDF
    print("\nExtracting data from PDF...")
    with pdfplumber.open(pdf_path) as pdf:
        print(f"  Total pages: {len(pdf.pages)}")
        
        # Extract summary
        print("  Extracting RESUMEN TOTAL...")
        summary_data = extract_summary_table(pdf)
        print(f"    Found {len(summary_data)} summary items")
        
        # Extract sections
        print("  Extracting sections...")
        sections = extract_sections(pdf)
        print(f"    Found {len(sections)} sections")
        for section in sections:
            print(f"      Section {section['numero']}: {section['titulo']}")
        
        # Process section tables
        print("  Processing tables...")
        section_details_dict = {}
        for section in sections:
            section_num = section['numero']
            details = process_section_tables(section)
            section_details_dict[section_num] = details
            print(f"    Section {section_num}: {len(details)} detail rows")
    
    # Validate sums
    print("\nValidating data...")
    validation_results = validate_sums(summary_data, section_details_dict)
    
    # Create output files
    filename_base = pdf_path.stem + '_extracted'
    # Handle double dots in filename (e.g., TR_011223_DGOMV..pdf -> TR_011223_DGOMV_extracted)
    filename_base = filename_base.replace('..', '').replace('._', '_')
    
    print("\nCreating output files...")
    section_details_dict = create_excel_file(summary_data, sections, section_details_dict, validation_results, filename_base)
    create_csv_files(summary_data, section_details_dict, validation_results, filename_base)
    
    # Print validation summary
    print("\n" + "="*60)
    print("VALIDATION SUMMARY")
    print("="*60)
    for result in validation_results:
        status_icon = "✓" if result['Estado'] == 'OK' else "⚠"
        print(f"{status_icon} {result['Unidad']:15} | "
              f"RESUMEN: {result['Total RESUMEN']:12.2f} | "
              f"Detalles: {result['Total Detalles']:12.2f} | "
              f"Diff: {result['Diferencia']:10.2f} ({result['Diferencia %']})")
    
    print("\n" + "="*60)
    print(f"✓ Extraction complete for {pdf_path.name}!")
    print("="*60)

def main():
    # List of PDF files to process
    pdf_files_to_process = [
        'TR_081220_DGOMV.pdf',
        'TR_011221_DGOMV.pdf',
        'TR_011222_DGOMV.pdf',
        'TR_011223_DGOMV..pdf',  # Note: has double dots
    ]
    
    processed_count = 0
    for pdf_filename in pdf_files_to_process:
        pdf_path = Path(pdf_filename)
        
        if not pdf_path.exists():
            # Try alternative patterns
            alt_patterns = [
                pdf_filename.replace('..', '.'),
                pdf_filename.replace('.pdf', '..pdf'),
            ]
            found = False
            for alt_pattern in alt_patterns:
                alt_path = Path(alt_pattern)
                if alt_path.exists():
                    pdf_path = alt_path
                    found = True
                    break
            
            if not found:
                print(f"\n⚠ Warning: File {pdf_filename} not found. Skipping...")
                continue
        
        try:
            process_pdf_file(pdf_path)
            processed_count += 1
        except Exception as e:
            print(f"\n✗ Error processing {pdf_path.name}: {str(e)}")
            import traceback
            traceback.print_exc()
            continue
    
    print(f"\n\n{'='*60}")
    print(f"PROCESSING COMPLETE: {processed_count}/{len(pdf_files_to_process)} files processed")
    print('='*60)

if __name__ == '__main__':
    main()
