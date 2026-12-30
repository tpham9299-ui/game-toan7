from pathlib import Path
s=Path('_kiemtra/chup.cjs').read_text(encoding='utf8')
s=s.replace("Analytics.login('HS01'","Analytics.login([null,'HS160','HS20762','HS16452','HS01','HS26557'][id]").replace("return r.gems.find(x=>x!==0 && MathEngine.polyEval(r.poly,x)!==0)","return -6").replace("../anh_minh_hoa_moi/anh_goc","chosen")
s=s.replace("await snap('s'+id);","await snap('s'+id);if(id===3){await open();await ev(()=>{Analytics.login('HS16452','7A1');Analytics.setDemo(true);__QA.enter(3)});await click('[data-a=skip]');await p.waitForFunction(()=>!!__QA.B()?.run);await wait(2400)}")
Path('_kiemtra/choice.cjs').write_text(s,encoding='utf8')
