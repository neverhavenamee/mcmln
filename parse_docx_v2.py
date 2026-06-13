import json
import re

input_path = r"C:\Users\PCPV\OneDrive\Documents\mcmln\MLN111.docx"
output_json = r"c:\Users\PCPV\OneDrive\Documents\mcmln\questions.json"
log_path = r"C:\Users\PCPV\.gemini\antigravity-ide\brain\868ca906-b53f-49ec-87ca-a550b03851c2\scratch\parser_log2.txt"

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
                paragraphs.append('')
        return paragraphs

def classify_paragraphs(paragraphs):
    classified = []
    # Option pattern: e.g. "A. something", "a) something", "A something", "a. something"
    # To avoid matching normal text like "A là một sinh viên", we require it to be short prefix and followed by text.
    # We will check if it starts with [A-Ea-e] followed by . or ) or space.
    # Note: "A là sinh viên" starts with "A " but is not an option. However, in options it's usually "A. ..." or "A) ...". 
    # Let's see: if it is "A. ", "A) ", "a. ", "a) ", "A) ", it is highly likely an option.
    # Let's match:
    # 1. Letter A-E/a-e followed by . or ) or -
    # 2. Letter A-E/a-e followed by space, but only if the paragraph is short or we are in an option block.
    option_regex = re.compile(r'^([A-Ea-e])[\.\)\-\s]\s*(.*)$')
    
    # Answer pattern: e.g. "A", "BCD", "a", "A@", "@B", "B @", "BCD@"
    # We strip spaces and @. If the result is 1-5 letters in A-E / a-e, it's an answer.
    def is_answer(text):
        t = text.replace('@', '').replace(' ', '').replace('\t', '')
        if not t:
            return False
        # Must be only A-E or a-e
        return bool(re.match(r'^[A-Ea-e]+$', t)) and len(t) <= 5

    for idx, p in enumerate(paragraphs):
        p_str = p.strip()
        if not p_str:
            classified.append({"index": idx, "type": "empty", "text": ""})
            continue
            
        # Check if starts with #
        if p_str.startswith('#'):
            classified.append({"index": idx, "type": "hash_question", "text": p_str})
            continue
            
        # Check if it is an answer
        if is_answer(p_str):
            clean_ans = p_str.replace('@', '').replace(' ', '').replace('\t', '').upper()
            classified.append({"index": idx, "type": "answer", "text": p_str, "clean_ans": clean_ans})
            continue
            
        # Check if it is an option
        opt_match = option_regex.match(p_str)
        if opt_match:
            # Let's be careful: "A là sinh viên..." starts with "A " but is a question text.
            # How to distinguish? If the letter is followed by a space and is a long sentence, and does not have a dot/parenthesis, it might be a question.
            # E.g. "A là một sinh viên có học lực kém..." (from paragraph 50)
            # If the divider is just a space and the rest is long, we check if it has a dot or paren.
            divider = p_str[1] if len(p_str) > 1 else ""
            rest = opt_match.group(2).strip()
            
            is_opt = True
            if divider not in ['.', ')', '-']:
                # Divider is space. Check if the rest of text looks like a question or normal sentence.
                # If it's a long sentence, or starts a block, it might not be an option.
                # E.g. "A là một sinh viên..." -> "là một sinh viên..."
                # In standard questions, options are usually: "A. Xanh-ximông...", "B. Phơbách..."
                # If the divider is just space, let's check if the letter is A-E and the next paragraphs are also options B, C, D.
                # To be safe, if divider is a space and rest has more than 30 characters and doesn't look like an option, we check if it is a question.
                # Let's see if we have many options with space divider. Actually, mostly they have dots or parentheses.
                if len(rest) > 20 and rest.split()[0] in ['là', 'có', 'đang', 'nảy', 'được']: # common Vietnamese verbs starting questions
                    is_opt = False
                    
            if is_opt:
                opt_letter = opt_match.group(1).upper()
                opt_text = rest
                # remove trailing @
                if opt_text.endswith('@'):
                    opt_text = opt_text[:-1].strip()
                classified.append({
                    "index": idx, 
                    "type": "option", 
                    "text": p_str, 
                    "letter": opt_letter, 
                    "opt_text": opt_text,
                    "ends_with_at": p_str.endswith('@')
                })
                continue
                
        # If it starts with '(' and contains 'Kiểu hỏi khác' or similar
        if p_str.startswith('(') or p_str.startswith('（'):
            classified.append({"index": idx, "type": "parenthesis_note", "text": p_str})
            continue
            
        # Otherwise, it's general text (could be a question without #, or a comment)
        classified.append({"index": idx, "type": "text", "text": p_str})
        
    return classified

def group_questions(classified):
    questions = []
    current_q = None
    
    logs = []
    
    i = 0
    n = len(classified)
    
    while i < n:
        c = classified[i]
        t = c["type"]
        txt = c["text"]
        
        if t == "empty":
            i += 1
            continue
            
        # If it is a hash_question, or if it is text and followed by options ahead
        is_new_question = False
        if t == "hash_question":
            is_new_question = True
        elif t == "text" or t == "parenthesis_note":
            # Check if there are options ahead before the next hash_question or answer
            has_options_ahead = False
            for k in range(i+1, min(i+6, n)):
                if classified[k]["type"] == "option":
                    has_options_ahead = True
                    break
                if classified[k]["type"] in ["hash_question", "answer"]:
                    break
            if has_options_ahead:
                is_new_question = True
                
        if is_new_question:
            # Save the previous question if it exists
            if current_q:
                # Post-process current question (e.g. check if it has options and answer)
                if not current_q["options"]:
                    logs.append(f"Warning: Question without options at index {current_q['original_index'] + 1}: '{current_q['question'][:60]}'")
                if not current_q["answer"]:
                    # Try to see if any option ends with @ and the next paragraph after it is an answer, but we missed it.
                    # Or maybe the answer is in the note.
                    logs.append(f"Warning: Question without answer at index {current_q['original_index'] + 1}: '{current_q['question'][:60]}'")
            
            # Start new question
            q_text = txt.lstrip('#').strip()
            current_q = {
                "question": q_text,
                "options": [],
                "answer": "",
                "notes": [],
                "original_index": c["index"]
            }
            questions.append(current_q)
            i += 1
            continue
            
        if t == "option":
            if not current_q:
                current_q = {
                    "question": f"Question at index {c['index'] + 1} (No header)",
                    "options": [],
                    "answer": "",
                    "notes": [],
                    "original_index": c["index"]
                }
                questions.append(current_q)
                logs.append(f"Warning: Option without active question at index {c['index'] + 1}")
                
            current_q["options"].append({
                "key": c["letter"],
                "text": c["opt_text"]
            })
            
            # Check if this option ends with '@' or if the next non-empty is an answer
            if c["ends_with_at"] or txt.endswith('@'):
                # Look ahead for an answer
                j = i + 1
                while j < n and classified[j]["type"] == "empty":
                    j += 1
                if j < n and classified[j]["type"] == "answer":
                    current_q["answer"] = classified[j]["clean_ans"]
                    i = j + 1
                    continue
            i += 1
            continue
            
        if t == "answer":
            if current_q:
                if current_q["answer"]:
                    logs.append(f"Warning: Duplicate answer '{c['clean_ans']}' for question at index {current_q['original_index'] + 1}. Existing answer: '{current_q['answer']}'")
                current_q["answer"] = c["clean_ans"]
            else:
                logs.append(f"Warning: Answer '{c['clean_ans']}' without question at index {c['index'] + 1}")
            i += 1
            continue
            
        # If it is parenthesis_note or text (which is not a new question)
        if current_q:
            current_q["notes"].append(txt)
        else:
            logs.append(f"Warning: Orphan text at index {c['index'] + 1}: '{txt}'")
        i += 1
        
    # Write logs
    with open(log_path, 'w', encoding='utf-8') as f:
        f.write(f"Total parsed: {len(questions)}\n")
        f.write("\n".join(logs))
        
    # Let's do a post-processing cleanup of options and answers
    cleaned_questions = []
    for q in questions:
        # Deduplicate options
        seen_keys = set()
        unique_opts = []
        for o in q["options"]:
            if o["key"] not in seen_keys:
                seen_keys.add(o["key"])
                unique_opts.append(o)
        q["options"] = unique_opts
        
        # If answer is empty but there's a note that is a single uppercase letter, it might be the answer
        if not q["answer"] and q["notes"]:
            for note in q["notes"]:
                note_clean = note.strip().upper()
                if len(note_clean) <= 4 and re.match(r'^[A-E]+$', note_clean):
                    q["answer"] = note_clean
                    q["notes"].remove(note)
                    break
        
        # Format notes
        if q["notes"]:
            q["explanation"] = "\n".join(q["notes"])
        else:
            q["explanation"] = ""
        del q["notes"]
        
        # Keep only questions that have at least some question text
        if q["question"].strip():
            cleaned_questions.append(q)
            
    with open(output_json, 'w', encoding='utf-8') as f:
        json.dump(cleaned_questions, f, ensure_ascii=False, indent=2)
        
    print(f"Parsed {len(cleaned_questions)} cleaned questions.")
    print(f"Log written to {log_path}")

def run():
    paragraphs = get_paragraphs(input_path)
    classified = classify_paragraphs(paragraphs)
    group_questions(classified)

if __name__ == '__main__':
    run()
