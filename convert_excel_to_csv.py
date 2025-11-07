#!/usr/bin/env python3
"""
Script to convert DNX_Ptes.xlsx to DNX_Ptes.csv for faster loading in the React app.
Run this script to generate the CSV file in the public folder.
"""

import pandas as pd
import os
import sys

def convert_excel_to_csv():
    # Get the script directory
    script_dir = os.path.dirname(os.path.abspath(__file__))
    
    # Paths
    excel_path = os.path.join(script_dir, 'worldbank-dashboard', 'public', 'DNX_Ptes.xlsx')
    csv_path = os.path.join(script_dir, 'worldbank-dashboard', 'public', 'DNX_Ptes.csv')
    
    # Check if Excel file exists
    if not os.path.exists(excel_path):
        print(f"Error: {excel_path} not found!")
        print("Please make sure DNX_Ptes.xlsx is in the public folder.")
        sys.exit(1)
    
    try:
        # Read Excel file
        print(f"Reading {excel_path}...")
        df = pd.read_excel(excel_path)
        
        # Save as CSV
        print(f"Writing {csv_path}...")
        df.to_csv(csv_path, index=False, encoding='utf-8')
        
        print(f"✓ Successfully converted to {csv_path}")
        print(f"  Rows: {len(df)}")
        print(f"  Columns: {len(df.columns)}")
        
    except Exception as e:
        print(f"Error converting file: {e}")
        sys.exit(1)

if __name__ == '__main__':
    convert_excel_to_csv()

