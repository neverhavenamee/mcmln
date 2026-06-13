import json
import re

input_path = r"C:\Users\PCPV\OneDrive\Documents\mcmln\MLN111.docx"
output_json = r"c:\Users\PCPV\OneDrive\Documents\mcmln\questions.json"
log_path = r"C:\Users\PCPV\.gemini\antigravity-ide\brain\868ca906-b53f-49ec-87ca-a550b03851c2\scratch\parser_log.txt"

# First, read paragraphs using the zipfile method to avoid external dependencies
import zipfile
import xml.etree.ElementTree as ET

def get_paragraphs(docx_path):
    with zipfile.ZipFile(docx_path) as z:
        xml_content = z.read('word/document.xml')
        root = ET.fromstring(xml_content)
        namespaces = {'w': 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'}
        paragraphs = []
        for para in root.findall('.//w:p', namespaces):
            texts = [node.text for node in para.findall('.//w:t', namespaces) if node.text]
            if texts:
                paragraphs.append(''.join(texts).strip())
            else:
                # Add empty paragraph to keep spacing if needed, but strip() might make it empty
                paragraphs.append('')
        return paragraphs

def clean_text(text):
    if not text:
        return ""
    # remove trailing @
    text = text.strip()
    if text.endswith('@'):
        text = text[:-1].strip()
    return text

def parse_docx():
    paragraphs = get_paragraphs(input_path)
    
    questions = []
    current_q = None
    
    # We will use regex to detect options
    # Options usually start with A. or B. or C. or D. or E. (case insensitive, or maybe with a space or parenthesis)
    option_pattern = re.compile(r'^([A-E])\.\s*(.*)$', re.IGNORECASE)
    
    # Answers are usually just "A", "B", "C", "D", "E" or "BCD" or "BCDE" etc.
    # Often, they follow the last option (which ends with @)
    # Let's write a state machine.
    
    logs = []
    
    i = 0
    n = len(paragraphs)
    while i < n:
        p = paragraphs[i].strip()
        if not p:
            i += 1
            continue
            
        # Check if it starts with #
        if p.startswith('#'):
            # It's a question or a comment
            text = p.lstrip('#').strip()
            # If it's something like "(Kiểu hỏi khác: ...)", we can store it as alternative text
            # or treat it as a new question, or as a note for the next/prev question.
            # Let's inspect if the next paragraphs are options.
            # We will search ahead for options.
            is_alt_question = False
            if text.startswith('(Kiểu hỏi khác:'):
                is_alt_question = True
                
            current_q = {
                "question": text,
                "options": [],
                "answer": "",
                "notes": [],
                "original_index": i
            }
            questions.append(current_q)
            i += 1
            continue
            
        # Check if it is an option
        opt_match = option_pattern.match(p)
        if opt_match:
            opt_letter = opt_match.group(1).upper()
            opt_text = clean_text(opt_match.group(2))
            
            # If we don't have a current question, create a dummy one
            if not current_q:
                current_q = {
                    "question": f"Question at paragraph {i+1} (No header)",
                    "options": [],
                    "answer": "",
                    "notes": [],
                    "original_index": i
                }
                questions.append(current_q)
                
            current_q["options"].append({
                "key": opt_letter,
                "text": opt_text
            })
            
            # Check if this option ends with '@' which indicates the end of options
            # Wait, our clean_text removed the '@', so let's check the original p
            if p.endswith('@'):
                # The next non-empty paragraph should be the answer
                # Let's scan for the answer
                j = i + 1
                while j < n and not paragraphs[j].strip():
                    j += 1
                if j < n:
                    ans_candidate = paragraphs[j].strip()
                    # An answer can be A, B, C, D, E or combinations like BCD, BCDE, etc.
                    # Let's see if it matches standard letters
                    if re.match(r'^[A-E]+$', ans_candidate):
                        current_q["answer"] = ans_candidate
                        i = j  # advance outer loop past the answer
                    else:
                        logs.append(f"Expected answer at para {j+1}, got: '{ans_candidate}' for question '{current_q['question'][:50]}...'")
            i += 1
            continue
            
        # If it's not a question starting with '#' and not an option:
        # It could be:
        # 1. A question that didn't start with '#' (like paragraph 89: "Theo cách phân chia...")
        # 2. A note or comment (like paragraphs 74-75: "(Hoặc còn gọi là khả tri...")
        # How do we distinguish? 
        # If it is followed by options (A., B., etc.) within the next 2-3 paragraphs, it is a question!
        # Otherwise, it's a note for the current question.
        
        # Let's look ahead to see if there are options coming up
        has_options_ahead = False
        for k in range(i+1, min(i+5, n)):
            if paragraphs[k].strip() and option_pattern.match(paragraphs[k].strip()):
                has_options_ahead = True
                break
                
        if has_options_ahead:
            # It's a question without a '#'!
            current_q = {
                "question": p,
                "options": [],
                "answer": "",
                "notes": [],
                "original_index": i
            }
            questions.append(current_q)
            logs.append(f"Found question without '#' at para {i+1}: '{p[:50]}...'")
        else:
            # It's a note for the current/previous question
            if current_q:
                current_q["notes"].append(p)
            else:
                logs.append(f"Orphan text at para {i+1}: '{p}'")
                
        i += 1

    # Write logs
    with open(log_path, 'w', encoding='utf-8') as f:
        f.write("\n".join(logs))
        
    # Write questions
    with open(output_json, 'w', encoding='utf-8') as f:
        json.dump(questions, f, ensure_ascii=False, indent=2)
        
    print(f"Parsed {len(questions)} questions.")
    print(f"Log written to {log_path}")

if __name__ == '__main__':
    parse_docx()
