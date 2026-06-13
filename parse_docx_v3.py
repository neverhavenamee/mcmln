import json
import re
import zipfile
import xml.etree.ElementTree as ET

input_path = r"C:\Users\PCPV\OneDrive\Documents\mcmln\MLN111.docx"
output_json = r"c:\Users\PCPV\OneDrive\Documents\mcmln\questions.json"
log_path = r"C:\Users\PCPV\.gemini\antigravity-ide\brain\868ca906-b53f-49ec-87ca-a550b03851c2\scratch\parser_log3.txt"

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

def parse_docx():
    paragraphs = get_paragraphs(input_path)
    
    # Filter empty paragraphs but keep track of indices
    non_empty = []
    for idx, p in enumerate(paragraphs):
        p_str = p.strip()
        if p_str:
            non_empty.append({"orig_idx": idx, "text": p_str})
            
    # Classify each non-empty paragraph
    # Option pattern: e.g. "A. text", "a) text", "A) text", "a. text", "A - text"
    option_regex = re.compile(r'^([A-Ea-e])[\.\)\-\s]\s*(.*)$')
    
    # Answer pattern: 1-5 letters from A-E or a-e, maybe with @
    def is_answer(text):
        t = text.replace('@', '').replace(' ', '').replace('\t', '')
        if not t:
            return False
        return bool(re.match(r'^[A-Ea-e]+$', t)) and len(t) <= 5

    classified = []
    for item in non_empty:
        t = item["text"]
        
        # Check answer first
        if is_answer(t):
            clean_ans = t.replace('@', '').replace(' ', '').replace('\t', '').upper()
            classified.append({
                "orig_idx": item["orig_idx"],
                "type": "answer",
                "text": t,
                "clean_ans": clean_ans
            })
            continue
            
        # Check option
        opt_match = option_regex.match(t)
        if opt_match:
            # Check for false positives: "A là...", "B là...", "C là..."
            # Often, if the divider is just space, and it's long, and is not part of a list
            divider = t[1] if len(t) > 1 else ""
            rest = opt_match.group(2).strip()
            
            is_opt = True
            if divider not in ['.', ')', '-']:
                # if divider is space, check if rest starts with common verbs and is long
                if len(rest) > 25 and rest.split()[0] in ['là', 'có', 'đang', 'nảy', 'được', 'khẳng']:
                    is_opt = False
                    
            if is_opt:
                letter = opt_match.group(1).upper()
                opt_text = rest
                if opt_text.endswith('@'):
                    opt_text = opt_text[:-1].strip()
                classified.append({
                    "orig_idx": item["orig_idx"],
                    "type": "option",
                    "text": t,
                    "letter": letter,
                    "opt_text": opt_text,
                    "ends_with_at": t.endswith('@')
                })
                continue
                
        # General text
        classified.append({
            "orig_idx": item["orig_idx"],
            "type": "text",
            "text": t
        })
        
    # Group into blocks based on options
    # Find all contiguous option sequences
    blocks = []
    i = 0
    n = len(classified)
    
    while i < n:
        if classified[i]["type"] == "option":
            # Start of option group
            start_opt_idx = i
            while i < n and classified[i]["type"] == "option":
                i += 1
            end_opt_idx = i - 1
            
            blocks.append({
                "option_start": start_opt_idx,
                "option_end": end_opt_idx,
                "options": classified[start_opt_idx:end_opt_idx+1]
            })
        else:
            i += 1
            
    # Now, for each option block, we find the answer and the question text
    questions = []
    logs = []
    
    for idx, block in enumerate(blocks):
        opt_start = block["option_start"]
        opt_end = block["option_end"]
        
        # 1. Find answer: it is usually the first non-option paragraph after the option group
        ans = ""
        ans_idx = -1
        # Look at the next few paragraphs
        for k in range(opt_end + 1, min(opt_end + 3, n)):
            if classified[k]["type"] == "answer":
                ans = classified[k]["clean_ans"]
                ans_idx = k
                break
                
        # 2. Determine range of paragraphs for the question text
        # It starts after the previous block's end (which is the answer of previous block, or option_end if no answer)
        prev_end = -1
        if idx > 0:
            prev_block = blocks[idx - 1]
            prev_ans_idx = questions[-1]["answer_idx"]
            prev_end = prev_ans_idx if prev_ans_idx != -1 else prev_block["option_end"]
            
        q_range_start = prev_end + 1
        q_range_end = opt_start - 1
        
        in_between = classified[q_range_start:q_range_end+1]
        
        # Classify the in-between paragraphs: which belong to previous question, which to current
        prev_explanations = []
        current_q_texts = []
        
        # Explanation indicators
        exp_prefixes = ["giải thích", "hướng dẫn", "lưu ý", "chú ý", "note", "hd", "đáp án", "trả lời"]
        alt_prefixes = ["kiểu hỏi khác", "cách hỏi khác", "hoặc", "học hiểu câu hỏi"]
        
        for p_idx, item in enumerate(in_between):
            t_text = item["text"]
            t_text_lower = t_text.lower()
            
            is_prev_explanation = False
            
            # If it explicitly starts with explanation keywords
            if any(t_text_lower.startswith(pref) or t_text_lower.startswith('#' + pref) for pref in exp_prefixes):
                is_prev_explanation = True
            # Or if it starts with "->" or is a short note and we are not at the very end of the range
            elif t_text_lower.startswith('->') and p_idx < len(in_between) - 1:
                is_prev_explanation = True
            # Or if it is in parentheses and represents alternative question text, AND we are NOT at the last paragraph
            # (which means it's an alternative question for the PREVIOUS question)
            elif (t_text.startswith('(') or t_text.startswith('（')) and any(pref in t_text_lower for pref in alt_prefixes) and p_idx < len(in_between) - 1:
                is_prev_explanation = True
            # Special case for short text lines that are clearly answers or single comments like "(Vấn đề giai cấp...)"
            elif (t_text.startswith('(') and t_text.endswith(')')) and p_idx < len(in_between) - 1:
                is_prev_explanation = True
                
            if is_prev_explanation:
                prev_explanations.append(t_text)
            else:
                current_q_texts.append(t_text)
                
        # Attach explanations to the previous question
        if prev_explanations and questions:
            exp_str = "\n".join(prev_explanations)
            if questions[-1]["explanation"]:
                questions[-1]["explanation"] += "\n" + exp_str
            else:
                questions[-1]["explanation"] = exp_str
                
        # Combine current question text
        q_text = "\n".join(current_q_texts)
        # remove leading # or spaces
        q_text = re.sub(r'^#+\s*', '', q_text).strip()
        
        # Format options
        opts_formatted = []
        for opt in block["options"]:
            opts_formatted.append({
                "key": opt["letter"],
                "text": opt["opt_text"]
            })
            
        questions.append({
            "id": idx + 1,
            "question": q_text,
            "options": opts_formatted,
            "answer": ans,
            "explanation": "",
            "answer_idx": ans_idx,
            "orig_idx": classified[opt_start]["orig_idx"]
        })
        
    # Write output
    # Remove temporary tracking fields before writing to JSON
    json_questions = []
    for q in questions:
        # Clean up any unresolved alternative questions or comments in question text
        # If the question text is empty, log it
        if not q["question"]:
            logs.append(f"Empty question text at id {q['id']}, orig_idx {q['orig_idx']}")
            q["question"] = "Câu hỏi trống"
            
        if not q["answer"]:
            logs.append(f"Empty answer at id {q['id']}, question: {q['question'][:50]}")
            
        json_questions.append({
            "id": q["id"],
            "question": q["question"],
            "options": q["options"],
            "answer": q["answer"],
            "explanation": q["explanation"]
        })
        
    with open(log_path, 'w', encoding='utf-8') as f:
        f.write(f"Total blocks found: {len(json_questions)}\n")
        f.write("\n".join(logs))
        
    with open(output_json, 'w', encoding='utf-8') as f:
        json.dump(json_questions, f, ensure_ascii=False, indent=2)
        
    print(f"Success! Parsed {len(json_questions)} questions.")
    print(f"Log written to {log_path}")

if __name__ == '__main__':
    parse_docx()
