"""Typed tests for a branch or expression inside a larger Go function.

A passing region also requires an independent build of the complete edited package.
The split marker stands for the entire model insertion, including any extra lines.
"""

from dataclasses import dataclass


@dataclass(frozen=True)
class Region:
    function: str
    imports: str
    template: str
    checks: tuple[str, ...]
    wrong: str


def region(imports, template, wrong, *checks):
    return Region("probe", imports, template, checks, wrong)


def rejected():
    return region(
        "errors fmt",
        "func probe() (*int,error) {\n§\n}",
        "return nil,nil",
        'func()bool{p,e:=probe();return p==nil && e!=nil && e.Error()!=""}()',
    )


REGIONS = {
    7: rejected(),
    105: rejected(),
    164: rejected(),
    197: rejected(),
    103: region(
        "fmt slices",
        "func probe(ns string, ref struct{Name string}) []string {\n§\n}",
        "return []string{ns}",
        'slices.Equal(probe("team",struct{Name string}{"app"}),[]string{"team/app"})',
        'slices.Equal(probe("another",struct{Name string}{"job"}),[]string{"another/job"})',
    ),
    169: region(
        "",
        "func probe(mapDBString *string) bool {\n§\nreturn false\n}; return true\n}",
        "if false {",
        'func()bool{empty,full:="","db";return !probe(&empty) && probe(&full)}()',
    ),
    225: region(
        "reflect",
        "type item struct{Key string; Value any};func probe(values []item) map[string]any {\n§\nreturn updates\n}",
        "updates:=map[string]any{}",
        'reflect.DeepEqual(probe([]item{{"n",17},{"s","x"},{"n",-1}}), map[string]any{"n":-1,"s":"x"})',
    ),
    290: region(
        "",
        "func probe(searchResData struct{Results []int}) bool {\n§\nreturn false\n};return true\n}",
        "if true {",
        "func()bool{return !probe(struct{Results []int}{}) && !probe(struct{Results []int}{[]int{}}) && probe(struct{Results []int}{[]int{1}})}()",
    ),
    315: region(
        "fmt errors",
        "func probe(root,config string,err error)([]string,error){path:=config;_=path;\nretu§\n}",
        "rn nil,nil",
        'func()bool{cause:=errors.New("no path");v,e:=probe("a","b",cause);return v==nil && errors.Is(e,cause)}()',
    ),
    335: region(
        "fmt strings",
        'func probe(serverResponse string)(*int,error){responseSplit:=strings.Split(serverResponse,"§SEP");if len(responseSplit)<3 {\n§\n};return new(int),nil\n}'.replace(
            "§SEP", "\\u00a7"
        ),
        "return nil,nil",
        'func()bool{v,e:=probe("a§b");return v==nil && e!=nil}()',
        'func()bool{v,e:=probe("a§b§c");return v!=nil && e==nil}()',
    ),
    345: region(
        "errors fmt",
        """type options struct{InputResultsFile,InputResultsFormat,InputFileMode string;ScorecardOpts struct{ResultsFile string}}
var errResultsPathEmpty=errors.New("empty results path")
func probe(o options,err error)error{if err!=nil{
§
}
if o.ScorecardOpts.ResultsFile==""{return errResultsPathEmpty}
return nil
}""",
        "return nil",
        'func()bool{e:=errors.New("validation");return errors.Is(probe(options{},e),e)}()',
        'func()bool{o:=options{};o.ScorecardOpts.ResultsFile="result";return probe(o,nil)==nil && errors.Is(probe(options{},nil),errResultsPathEmpty)}()',
    ),
    366: region(
        "strings",
        "type model struct{Name,ID string};func probe(a,b model) int {return §\n}",
        "0",
        'probe(model{"Alpha","2"},model{"Beta","1"})<0',
        'probe(model{"Alpha","a"},model{"Alpha","b"})==0',
        'probe(model{"Z","0"},model{"A","9"})>0',
    ),
    442: region(
        "strings slices",
        """type filter struct{ContentIDList []string}
func probe(find filter) ([]string, []any) {
where,args:=[]string{"1 = 1"},[]any{}
§
    placeholders := make([]string, 0, len(find.ContentIDList))
    for range find.ContentIDList { placeholders = append(placeholders, "?") }
    if len(placeholders)>0 {
        where=append(where,"content_id IN ("+strings.Join(placeholders,",")+")")
        for _,id:=range find.ContentIDList {args=append(args,id)}
    }
}
return where,args
}""",
        "if false {",
        'func()bool{w,a:=probe(filter{[]string{"z","y"}});return slices.Equal(w,[]string{"1 = 1","content_id IN (?,?)"}) && len(a)==2 && a[0]=="z" && a[1]=="y"}()',
        "func()bool{w,a:=probe(filter{[]string{}});return len(w)==1 && len(a)==0}()",
    ),
    475: region(
        "",
        "func probe(trackHeight,thumbSize,scrollableLines,yOffset int) int {thumbPos:=yOffset*(§\nreturn thumbPos\n}",
        "trackHeight) / scrollableLines",
        "probe(8,2,12,6)==3",
        "probe(9,3,12,12)==6",
    ),
}

REGIONS.update(
    {
        203: region(
            "strings",
            """
type response struct {StatusCode int; Status string; Body []byte}
func probe(bodyStr string) response {return response{StatusCode:404,Status:"404 Not Found",§
}""",
            "Body: nil,\n}",
            'string(probe("line one\\nline two\\n\\n").Body)=="line one\\nline two"',
            'string(probe("  detail ").Body)=="  detail " && len(probe("").Body)==0',
        ),
        238: region(
            "",
            """
type query struct{Offset,PageSize int}
type builder struct{offset,limit int}
func(b *builder) Offset(n int)*builder{b.offset=n;return b}
func(b *builder) Limit(n int)*builder{b.limit=n;return b}
func probe(offset,size int)*builder{o:=struct{query query}{query{offset,size}};_=o
sb:=&builder{-1,-1}
§
sb=sb.Limit(int(o.query.PageSize)+1)
}
return sb
}""",
            "if o.query.PageSize>0 {",
            "func()bool{b:=probe(4,2);return b.offset==4 && b.limit==3}()",
            "func()bool{b:=probe(4,0);return b.offset==4 && b.limit== -1}()",
            "func()bool{b:=probe(0,2);return b.limit==3 && b.offset<=0}()",
        ),
        267: region(
            "fmt strings",
            "func probe(ignored string)string{§\n}",
            'return "Targets should be unique."',
            'strings.Contains(probe("oak,pine"),"oak,pine")',
            'strings.Contains(probe("maple"),"maple")',
        ),
        373: region(
            "",
            'type info struct{ID string};func probe()info{return info{ID:"http§\n}}',
            '.handler.defender",',
            'probe().ID=="http.handlers.defender"',
        ),
    }
)

REGIONS.update(
    {
        55: region(
            "",
            """type display struct{Disp,MCPMode bool}
func probe(p display)bool{§
return true
}
return false
}""",
            "if p.MCPMode {",
            "probe(display{}) && !probe(display{true,false}) && !probe(display{false,true}) && !probe(display{true,true})",
        ),
        236: region(
            "errors fmt path/filepath strings",
            """var utils=struct{RelToCwd func(string)string}{func(s string)string{return filepath.Base(s)}}
func probe(testFile string)(bool,error){§
}""",
            "return true,nil",
            'func()bool{ok,e:=probe("cases/a.py");return !ok && e!=nil && strings.Contains(e.Error(),"a.py")}()',
            'func()bool{_,e:=probe("cases/b.py");return e!=nil && strings.Contains(e.Error(),"b.py")}()',
        ),
        243: region(
            "strings",
            """func probe(row []string,col,width int)string{cols:=len(row);_=cols
val:=row[col];pad:=width-len(val);_=pad;left:=1
§
return strings.Repeat(" ",left)+val+strings.Repeat(" ",right)
}""",
            "right:=1",
            'probe([]string{"id","a"},1,6)==" a    "',
            'probe([]string{"-2","x"},0,5)==" -2  " && probe([]string{"id","x-"},1,6)==" x-   "',
        ),
        262: region(
            "fmt errors strings",
            """const inputCommand="command"
const ErrInvalidToolInputType="invalid input type"
func probe(ok bool)(*int,error){if !ok {§
return new(int),nil
}""",
            "return new(int),nil\n}",
            'func()bool{out,e:=probe(false);return out==nil && e!=nil && strings.Contains(e.Error(),"command")}()',
            "func()bool{out,e:=probe(true);return out!=nil && e==nil}()",
        ),
        289: region(
            "fmt strings",
            """var errors=struct{Errorf func(string,...any)error}{fmt.Errorf}
func probe(fieldName string)(*int,error){return nil,e§
}""",
            'rrors.Errorf("invalid expression")',
            'func()bool{out,e:=probe("items");return out==nil && e!=nil && strings.Contains(e.Error(),"items")}()',
            'func()bool{_,e:=probe("counts");return e!=nil && strings.Contains(e.Error(),"counts")}()',
        ),
        413: region(
            "time",
            """type bounds struct{sinceTime,untilTime time.Time}
type FetcherOptions struct{StartTime,StopTime time.Time}
func probe(s bounds)FetcherOptions{return FetcherOptions{§
}}""",
            "StartTime:s.sinceTime,",
            "func()bool{b:=bounds{time.Unix(2,0),time.Unix(4,0)};o:=probe(b);return o.StartTime.IsZero() && o.StopTime.Equal(b.untilTime)}()",
        ),
        495: region(
            "net",
            """func probe(ipv6 net.IP)net.IP{§
return ipv6
}""",
            "ipv6[12]=0",
            'probe(net.ParseIP("::ffff:192.0.2.8")).To4()==nil',
            'func()bool{ip:=probe(net.ParseIP("2001:db8::5"));return ip.To4()==nil && !ip.IsMulticast()}()',
        ),
    }
)
REGIONS[106] = region(
    "",
    """const undefinedPort=int32(0)
func probe(p *int32)map[int32]struct{}{definedPorts:=make(map[int§
if p!=nil && *p!=undefinedPort {definedPorts[*p]=struct{}{}}
return definedPorts
}""",
    "32]struct{});const undefinedPort int32=80",
    "func()bool{zero,http:=int32(0),int32(80);m:=probe(&http);_,ok:=m[http];return ok && len(m)==1 && len(probe(&zero))==0 && probe(nil)!=nil}()",
)

REGIONS[56] = region(
    "os path/filepath",
    """var log=struct{Errorf func(string,...any)}{func(string,...any){}}
type materialInfo struct{tmpDir string}
func probe(parentDir,buildDir string)*materialInfo{material:=new(materialInfo)
if buildDir!=""{material.tmpDir=filepath.Join(parentDir,buildDir)}else{§
return material
}""",
    "material.tmpDir=parentDir\n}",
    'func()bool{a,b:=probe("/tmp",""),probe("/tmp","");if a==nil||b==nil||a.tmpDir==b.tmpDir||filepath.Dir(a.tmpDir)!="/tmp"||filepath.Dir(b.tmpDir)!="/tmp"{return false};for _,p:=range []string{a.tmpDir,b.tmpDir}{s,e:=os.Stat(p);if e!=nil||!s.IsDir(){return false}};return true}()',
    'probe("/tmp","custom").tmpDir=="/tmp/custom"',
)

REGIONS[246] = region(
    "errors fmt",
    """func probe(err error)error{§
}
return nil
}""",
    "if err!=nil{return nil",
    "probe(nil)==nil",
    'func()bool{e:=errors.New("writer closed");return errors.Is(probe(e),e)}()',
)
