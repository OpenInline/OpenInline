"""Executable contracts for gaps in gaps.tsv. No upstream function bodies here.

Each entry names the original function, its standard-library imports, boolean
assertions, and a compilable incorrect insertion used as a negative control.
"""

CASES = {}

# Imports available to the original file but unused by the extracted function.
FILE_IMPORTS = {215: {"fmt"}, 339: {"path/filepath"}}


def case(number, name, imports, wrong, *checks):
    if number in CASES:
        raise ValueError(f"Duplicate function fixture for gap {number}")
    CASES[number] = name, imports.split(), wrong, checks


case(
    2,
    "normalizeGlyph",
    "unicode/utf8 strings slices",
    'row += "x"\n}\nout[i]=row\n} else {',
    'slices.Equal(normalizeGlyph([]string{"猫","abc"},3), []string{"猫  ","abc","   "})',
    "len(normalizeGlyph(nil,0)) == 0",
)
case(
    9,
    "outputFile",
    "encoding/hex path/filepath",
    " filepath.Join(dir, h)",
    'outputFile("cache", nil) == ""',
    'outputFile("cache", []byte{0x0a,0xff}) == "cache/0a/0aff-d"',
)
case(
    11,
    "setIndent",
    "strings reflect",
    ", 0)",
    'reflect.DeepEqual(setIndent([][]string{{"s","xy"},{"long","z"}},0), [][]string{{"s   ","xy"},{"long","z"}})',
    'reflect.DeepEqual(setIndent([][]string{{"s","xy"},{"long","z"}},1), [][]string{{"s","xy"},{"long","z "}})',
)
case(
    43,
    "DQEscapeString",
    "strings",
    'return ""',
    'DQEscapeString("plain") == "plain"',
    'DQEscapeString(`a "b"`) == `"a \\"b\\""`',
)
case(
    60,
    "ConvertInt64PToFloat64P",
    "",
    "return new(float64)\n}",
    "ConvertInt64PToFloat64P(nil) == nil",
    "func()bool{n:=int64(-47);p:=ConvertInt64PToFloat64P(&n);return p!=nil && *p == -47}()",
)
case(
    72,
    "formatNeo4jConfig",
    "strings",
    'ame, "_", "_")',
    'formatNeo4jConfig("db.a_b") == "NEO4J_db_a__b"',
    'formatNeo4jConfig("") == "NEO4J_"',
)
case(
    114,
    "FormatTxtRecord",
    "fmt math strings",
    'of the input is %v", func()float64{panic(0)}())',
    'func()bool{v,e:=FormatTxtRecord("hello");return v=="hello" && e==nil}()',
    'func()bool{v,e:=FormatTxtRecord(strings.Repeat("x",256));return e==nil && v==fmt.Sprintf("%q %q",strings.Repeat("x",255),"x")}()',
    'func()bool{_,e:=FormatTxtRecord(strings.Repeat("x",4050));return e!=nil}()',
)
case(
    163,
    "isPathWithinDirectory",
    "path/filepath strings",
    "rel, err := filepath.Rel(path, dir)",
    'isPathWithinDirectory("/d/sub/a","/d")',
    '!isPathWithinDirectory("/dog","/d")',
    '!isPathWithinDirectory("", "/d")',
)
case(
    166,
    "generateCarveQuery",
    "",
    'CT 0" ',
    'generateCarveQuery("a.txt",false) == "SELECT * FROM carves WHERE carve=1 AND path = \'a.txt\';"',
    'generateCarveQuery("a%",true) == "SELECT * FROM carves WHERE carve=1 AND path LIKE \'a%\';"',
)
case(
    242,
    "volumePercent",
    "",
    "if maxVolume == 1 {",
    "volumePercent(30,0)==30",
    "volumePercent(-1,8)==0",
    "volumePercent(5,8)==62",
    "volumePercent(10,8)==100",
)
case(
    316,
    "SubtractSlice",
    "slices",
    'diff := []string{"extra"}',
    'slices.Equal(SubtractSlice([]string{"a","b","a","c"},[]string{"b"}),[]string{"a","a","c"})',
    "len(SubtractSlice(nil,nil)) == 0",
)
case(
    339,
    "moduleConfigPathDepth",
    "path strings path/filepath",
    "dir := path.Dir(configPath)",
    'moduleConfigPathDepth("go.mod")==0',
    'moduleConfigPathDepth("/go.mod")==0',
    'moduleConfigPathDepth("a/b/go.mod")==2',
    'moduleConfigPathDepth("conf")==0 && moduleConfigPathDepth("/conf")==0',
    'moduleConfigPathDepth("/one/two/conf")==2 && moduleConfigPathDepth("one/../two/conf")==1',
)
case(
    341,
    "maxRowLen",
    "unicode/utf8",
    "for _,r:=range rows {maxLen=max(maxLen,utf8.RuneCountInString(r)+1)}",
    "maxRowLen(nil)==0",
    'maxRowLen([]string{"猫猫","abc","d"})==3',
    'maxRowLen([]string{"a","街路"})==2',
)
case(
    357,
    "pcm16ToFloat32LE",
    "encoding/binary math bytes",
    "s := int16(pcm[2*i])",
    "bytes.Equal(pcm16ToFloat32LE([]byte{0,128,0,64,99}), []byte{0,0,128,191,0,0,0,63})",
    "len(pcm16ToFloat32LE(nil))==0",
)
case(
    364,
    "ParseTagSetting",
    "strings reflect",
    'settings[k]=values[1]\n} else if k!="" {\nsettings[k]=""',
    'reflect.DeepEqual(ParseTagSetting(" one:a:b;TWO;;", ";"), map[string]string{"ONE":"a:b","TWO":"TWO"})',
    'reflect.DeepEqual(ParseTagSetting(`a:x\\;y`, ";"), map[string]string{"A":"x;y"})',
)
case(
    377,
    "clamp",
    "",
    "return low",
    "clamp(-8,-3,4)==-3",
    "clamp(7,-3,4)==4",
    "clamp(2,-3,4)==2",
    "clamp(0,0,0)==0",
)
case(
    425,
    "formatQty",
    "math fmt strings",
    "if v != math.Trunc(v) {",
    'formatQty(3)=="3"',
    'formatQty(-0.125)=="-0.125"',
    'formatQty(4.00005)=="4.00005"',
)
case(
    478,
    "readFullOrEOF",
    "strings io",
    "total += n; if n>0{return 0,nil}",
    'func()bool{b:=make([]byte,5);n,e:=readFullOrEOF(strings.NewReader("ab"),b);return n==2 && e==io.EOF && string(b[:2])=="ab"}()',
    'func()bool{b:=make([]byte,2);n,e:=readFullOrEOF(strings.NewReader("abc"),b);return n==2 && e==nil && string(b)=="ab"}()',
)
case(
    497,
    "fillRect",
    "image image/color",
    "if px > bounds.Min.X && px < bounds.Max.X && py >= bounds.Min.Y && py < bounds.Max.Y {",
    "func()bool{m:=image.NewRGBA(image.Rect(3,4,7,7));c:=color.RGBA{255,1,2,255};fillRect(m,2,3,4,3,c);for p:=3;p<7;p++{for q:=4;q<7;q++{if (m.RGBAAt(p,q)==c)!=(p<6 && q<6){return false}}};return true}()",
)
case(
    504,
    "ConvertInt32PToFloat32P",
    "",
    "f++; return &f",
    "ConvertInt32PToFloat32P(nil)==nil",
    "func()bool{n:=int32(-135);p:=ConvertInt32PToFloat32P(&n);return p!=nil && *p == -135}()",
)

# Minimal collaborators for isolated method tests. The original function and
# every model insertion still come from the reconstructed repository file.
SUPPORT = {
    17: "type GenericMap struct { Data map[string]any }",
    24: 'const awsIAMRoleGenerationKey = "generation"',
    28: "type Platform int; const (PlatformLinux Platform = iota; PlatformDarwin; PlatformWindows; PlatformTermux)",
    98: 'var errNotFound = errors.New("missing")',
    126: 'var errNotFound = errors.New("missing")',
    136: "const trimLimit = 8",
    200: "type Summary struct { Transitioning, Error bool; State string; Message []string }",
    208: "type model struct { rowCount, rowOffset, height int }; func(m model) maxVisibleRows() int {return m.height}",
    393: "type framer struct { path []string }",
    476: "type ContainerSelector struct { Containers []string }",
    493: "type AppConfig struct { Gcid, Gcess string }",
}

case(
    17,
    "(in *GenericMap) UnmarshalJSON",
    "encoding/json",
    "in.Data = nil; return nil",
    'func() bool { var m GenericMap; if m.UnmarshalJSON([]byte(`{"old":1}`)) != nil || m.UnmarshalJSON([]byte(`{"new":2}`)) != nil {return false}; _, stale := m.Data["old"]; return !stale && m.Data["new"] == float64(2) }()',
    'func() bool { var m GenericMap; return m.UnmarshalJSON([]byte("{")) != nil }()',
)
case(
    24,
    "getGeneration",
    "strconv",
    "generation := int64(42)",
    "func() bool { n,e:=getGeneration(nil);return n==0 && e==nil }()",
    'func() bool { n,e:=getGeneration(map[string][]byte{awsIAMRoleGenerationKey: []byte("987")});return n==987 && e==nil }()',
    'func() bool { _,e:=getGeneration(map[string][]byte{awsIAMRoleGenerationKey: []byte("?")});return e!=nil }()',
)
case(
    28,
    "installHint",
    "strings",
    "se Platform(99):",
    'strings.Contains(installHint(PlatformTermux),"termux-api")',
    'strings.Contains(installHint(PlatformLinux),"alsa-utils")',
    '!strings.Contains(installHint(Platform(99)),"termux-api")',
)
case(
    98,
    "getFromCookieHeader",
    "errors strings",
    'if ok {\nreturn "",errNotFound',
    'func() bool {v,e:=getFromCookieHeader(map[string]string{"cookie":"abc=11; a=x=y; b=7"},"a");return v=="x=y" && e==nil}()',
    'func() bool {_,e:=getFromCookieHeader(nil,"missing");return e==errNotFound}()',
)
case(
    126,
    "getCredFromCustomHeader",
    "errors strings",
    "if ok {",
    'func() bool {v,e:=getCredFromCustomHeader(map[string]string{"token":"X"},"Token");return v=="X" && e==nil}()',
    'func() bool {_,e:=getCredFromCustomHeader(nil,"missing");return e==errNotFound}()',
)
case(
    136,
    "trimBytes",
    "bytes",
    'ta[:0], ""',
    'func() bool {v,s:=trimBytes([]byte("abc"));return string(v)=="abc" && s==""}()',
    'func() bool {b:=bytes.Repeat([]byte("a"),trimLimit+1);v,s:=trimBytes(b);return len(v)==trimLimit && s=="..."}()',
)
case(
    200,
    "(s Summary) String",
    "strings",
    'msg := "unexpected"',
    'Summary{State:"ready"}.String()=="ready"',
    'Summary{Error:true,Message:[]string{"a","b"}}.String()=="error] a, b"',
    'Summary{Transitioning:true,Error:true}.String()=="[progressing,error]"',
)
case(
    208,
    "(m model) visibleRows",
    "",
    "return rows",
    "model{rowCount:10,rowOffset:9,height:4}.visibleRows()==1",
    "model{rowCount:10,rowOffset:10,height:4}.visibleRows()==0",
    "model{rowCount:10,rowOffset:2,height:3}.visibleRows()==3",
)
case(
    215,
    "readString",
    "io encoding/binary unicode/utf16 bytes errors fmt",
    'rn "", nil',
    'func() bool {v,e:=readString(bytes.NewReader([]byte{0,65,0,0,0,66}));return e==nil && v=="A"}()',
    "func() bool {_,e:=readString(bytes.NewReader([]byte{2}));return errors.Is(e,io.ErrUnexpectedEOF)}()",
    'func() bool {v,e:=readString(bytes.NewReader(nil));return e==nil && v==""}()',
    'func()bool{s,e:=readString(bytes.NewReader([]byte{0,65,0xd8,0x3d,0xde,0,0,0,0,66}));return e==nil && s=="A😀"}()',
    'func()bool{s,e:=readString(bytes.NewReader([]byte{0,65,0}));return s=="" && errors.Is(e,io.ErrUnexpectedEOF)}()',
    'func()bool{s,e:=readString(bytes.NewReader(nil));return e==nil && s==""}()',
)
case(
    393,
    "(df *framer) key",
    "strings",
    'path, "_")',
    '(&framer{}).key()=="Value"',
    '(&framer{path:[]string{"parent",".","child"}}).key()=="parent.child"',
)
case(
    476,
    "(s ContainerSelector) IsContainerSelected",
    "slices",
    "return false",
    '(ContainerSelector{}).IsContainerSelected("api")',
    '(ContainerSelector{[]string{"job","api"}}).IsContainerSelected("api")',
    '!(ContainerSelector{[]string{"job"}}).IsContainerSelected("api")',
)
case(
    493,
    "validateCookies",
    "fmt",
    "return nil",
    'validateCookies(&AppConfig{Gcid:"a",Gcess:"b"})==nil',
    'validateCookies(&AppConfig{Gcid:"a"})!=nil',
    'validateCookies(&AppConfig{Gcess:"b"})!=nil',
)

SUPPORT.update(
    {
        59: """type Model struct { targetHeight, metaHeight int; rowSeparator bool; rows, pageStartIndices []int }
func(m *Model) GetVisibleRows() []int {return m.rows}
func(m *Model) rowLineCount(height int) int {return height}""",
        116: """type Message struct { Role,Name string; Contents []MessageContent; Metadata map[string]any }
type MessageContent struct { Type string; Data json.RawMessage }""",
        381: """var logger = struct{Infof func(string,...any)}{func(string,...any){}}""",
        457: """type ErrGeekTimeAPIBadCode struct {Path,ResponseString string}""",
        490: """type logRecorder struct {msg string; args []any}
func(l *logRecorder) Error(msg string,args ...any){l.msg=msg;l.args=args}
type slogToLogrAdapter struct {logger *logRecorder}""",
        511: """type field struct {n int}; func(f *field) Len()int{return f.n}
func(f *field) Extend(n int){f.n+=n}
type framer struct {fields []*field}""",
    }
)
case(
    59,
    "(m *Model) buildPageStartIndices",
    "slices",
    "currentPageLines = 0",
    "func() bool {m:=Model{targetHeight:5,rows:[]int{3,3,2,2}};m.buildPageStartIndices();return slices.Equal(m.pageStartIndices,[]int{0,1,2})}()",
    "func() bool {m:=Model{targetHeight:5,rowSeparator:true,rows:[]int{2,2,1}};m.buildPageStartIndices();return slices.Equal(m.pageStartIndices,[]int{0,1})}()",
)
case(
    116,
    "cloneMessage",
    "encoding/json",
    'Name: "",\n}',
    'func() bool {m:=Message{Role:"a",Name:"b",Contents:[]MessageContent{{"x",json.RawMessage("45")}},Metadata:map[string]any{"k":"v"}}; c:=cloneMessage(m);if c.Role!=m.Role || c.Name!=m.Name || len(c.Contents)!=1 || string(c.Contents[0].Data)!="45" || c.Metadata["k"]!="v"{return false};c.Contents[0].Data[0]=0;c.Metadata["k"]="w";return string(m.Contents[0].Data)=="45" && m.Metadata["k"]=="v"}()',
)
case(
    344,
    "waitContext",
    "context time",
    "t := time.NewTimer(delay); defer t.Stop(); if ctx.Err()!=nil{return nil}; select { case <-ctx.Done():",
    "func() bool {ctx,cancel:=context.WithCancel(context.Background());cancel();return waitContext(ctx, time.Millisecond)==context.Canceled}()",
    "waitContext(context.Background(),0)==nil",
)
case(
    381,
    "retry",
    "context time fmt errors strconv",
    "if err != nil { return err }; }",
    'func() bool {calls:=0; e:=retry(context.Background(),3,0,func()error{calls++;if calls==1{return errors.New("temporary")};return nil});return e==nil && calls==2}()',
    "func() bool {calls:=0;e:=retry(context.Background(),2,0,func()error{calls++;return context.Canceled});return errors.Is(e,context.Canceled) && calls==1}()",
)
case(
    457,
    "(e ErrGeekTimeAPIBadCode) Error",
    "strings fmt",
    "return e.Path",
    'func() bool {msg:=(ErrGeekTimeAPIBadCode{"/one","bad body"}).Error();return strings.Contains(msg,"/one") && strings.Contains(msg,"bad body")}()',
)
case(
    490,
    "(a *slogToLogrAdapter) Error",
    "errors",
    "args := keysAndValues",
    'func() bool {l:=new(logRecorder);a:=slogToLogrAdapter{l};e:=errors.New("full");a.Error(e,"write","disk",17);fields:=map[any]any{};if len(l.args)!=4{return false};for i:=0;i<len(l.args);i+=2 {fields[l.args[i]]=l.args[i+1]};return l.msg=="write" && fields["error"]==e && fields["disk"]==17}()',
)
case(
    511,
    "(df *framer) extendFields",
    "",
    "xtend(idx + 1)",
    "func() bool {a,b,c:=&field{2},&field{8},&field{};f:=framer{[]*field{a,b,c}};f.extendFields(4);return a.n==5 && b.n==8 && c.n==5}()",
)

# Public contracts for a second pass over unresolved completions.
SUPPORT.update(
    {
        12: """type targetKind string
func(k targetKind) String() string {return string(k)}
type target interface {TargetType() targetKind; TargetID() string}
type userTarget string
func(userTarget) TargetType() targetKind {return "team"}
func(t userTarget) TargetID() string {return string(t)}
type UserOverride struct {Start, End time.Time; AddUserID, RemoveUserID string; Target target}
const debugTimeFmt = "MonJan2_2006@3:04pm" """,
        14: 'type UserInfoResponse struct { Email string `json:"email,omitempty"`; AdditionalClaims map[string]any `json:"-"` }',
        29: """type Window struct{feeds *table}
type table struct{changed, selected func(int,int)}
func(t *table) SetSelectionChangedFunc(f func(int,int))*table{t.changed=f;return t}
func(t *table) SetSelectedFunc(f func(int,int))*table{t.selected=f;return t}""",
        149: """type serviceState int
const(serviceAuto serviceState=iota;serviceEnabled;serviceDisabled)
var exporters = struct{SupportedExporters []string}{[]string{"disk","net","cpu","mem"}}
func setAutoServicesState(states map[string]serviceState,v serviceState){
 for _,s:=range exporters.SupportedExporters {if states[s]==serviceAuto{states[s]=v}}
}""",
        281: """type HostedFile struct{RandomName string}
type Server struct{HostedFiles map[string]HostedFile}
var messages []string
var output=struct{PrintfFrameworkError func(string,...any)}{func(f string,a ...any){messages=append(messages,fmt.Sprintf(f,a...))}}""",
        291: """var output=struct{PrintFrameworkError func(string)}{func(string){}}""",
        361: "type Metrics struct{Path string};type FluentdSpec struct{Workers int32;Metrics *Metrics}",
        488: """type Endpoint struct{}
type element struct{sync.RWMutex;endpoint *Endpoint}
type pool struct{sticky *Endpoint}
func(p pool) FindStickyEndpoint(any,string,bool)*Endpoint{return p.sticky}
type LeastConnection struct{pool pool;logger any;initialEndpoint string;mustBeSticky bool;lastEndpoint *Endpoint;next func(int)*element}""",
    }
)

case(
    12,
    "(o UserOverride) String",
    "fmt strings time",
    "if false {",
    'strings.Contains((UserOverride{AddUserID:"fern"}).String(),"fern")',
    'strings.Contains((UserOverride{Target:userTarget("pine")}).String(),"team(pine)")',
)
case(
    14,
    "(u *UserInfoResponse) UnmarshalJSON",
    "encoding/json reflect strings",
    "err := json.Unmarshal(b, &ui); if err != nil { return nil",
    'func()bool{u:=UserInfoResponse{}; e:=u.UnmarshalJSON([]byte(`{"email":"x","extra":12}`)); _,dup:=u.AdditionalClaims["email"];return e==nil && u.Email=="x" && !dup && u.AdditionalClaims["extra"]==float64(12)}()',
    'func()bool{u:=UserInfoResponse{Email:"old"};return u.UnmarshalJSON([]byte(`{"email":[]}`))!=nil && u.Email=="old"}()',
)
case(
    29,
    "(w *Window) RegisterSelectedFeedFunc",
    "",
    "w.feeds.SetSelectedFunc(f)",
    "func()bool{w:=Window{new(table)};r,c:=0,0;w.RegisterSelectedFeedFunc(func(x,y int){r,c=x,y});if w.feeds.changed==nil||w.feeds.selected!=nil{return false};w.feeds.changed(5,2);return r==5&&c==2}()",
)
case(
    149,
    "applyAutodetection",
    "",
    "for _,service:=range detectedServices { if serviceStates[service]==serviceAuto {serviceStates[service]=serviceDisabled",
    'func()bool{s:=map[string]serviceState{"disk":serviceAuto,"cpu":serviceEnabled,"mem":serviceDisabled};applyAutodetection(s,[]string{"disk","mem"});return s["disk"]==serviceEnabled && s["net"]==serviceDisabled && s["cpu"]==serviceEnabled && s["mem"]==serviceDisabled}()',
)
case(
    281,
    "(httpServer *Server) GetRandomName",
    "fmt",
    'return ""\n}',
    'func()bool{s:=Server{map[string]HostedFile{"book":{"p"}}};return s.GetRandomName("")=="p" && s.GetRandomName("book")=="p"}()',
    'func()bool{messages=nil;s:=Server{};return s.GetRandomName("")=="" && len(messages)==1}()',
)
case(
    291,
    "parseNegotiateOsVersion",
    "bytes encoding/binary unicode/utf16",
    "for i:=range u16 {u16[i]=0}",
    'func()bool{s,ok:=parseNegotiateOsVersion([]byte{65,0,0x3d,0xd8,0,0xde,0,0},true);return ok && s=="A😀"}()',
    "func()bool{_,ok:=parseNegotiateOsVersion([]byte{65,0,0},true);return !ok}()",
    'func()bool{s,ok:=parseNegotiateOsVersion([]byte{65,0},false);return ok && s=="A"}()',
)
case(
    361,
    "(f *FluentdSpec) GetFluentdMetricsPath",
    "",
    'if f.Metrics.Path=="" {if f.Workers>0 {',
    '(&FluentdSpec{1,&Metrics{}}).GetFluentdMetricsPath()=="/metrics"',
    '(&FluentdSpec{3,&Metrics{}}).GetFluentdMetricsPath()=="/aggregated_metrics"',
    'func()bool{m:=Metrics{"/custom"};s:=FluentdSpec{3,&m};return s.GetFluentdMetricsPath()=="/custom" && m.Path=="/custom"}()',
)
case(
    488,
    "(r *LeastConnection) Next",
    "sync",
    "return nil",
    'func()bool{e:=new(Endpoint);r:=LeastConnection{lastEndpoint:e,initialEndpoint:"gone",next:func(int)*element{return nil}};return r.Next(1)==nil && r.lastEndpoint==nil && r.initialEndpoint==""}()',
    "func()bool{e:=new(Endpoint);r:=LeastConnection{next:func(i int)*element{if i!=2{return nil};return &element{endpoint:e}}};return r.Next(2)==e && r.lastEndpoint==e}()",
)

SUPPORT.update(
    {
        109: """type responseItem struct{Success bool; RowsUpdated *int64;RowsUpdatedBatch []int64;ResultHeaders []string;ResultSet []map[string]any;ResultSetList [][]any;Error string}
type wsError struct{RequestIdx int;Msg string;Code int}
func newWSError(i,c int,msg string) wsError{return wsError{i,msg,c}}
func capitalize(s string)string{return strings.ToUpper(s[:1])+s[1:]}""",
        309: """type TerminateOption func()
type Container interface{Terminate(context.Context,...TerminateOption)error}
var alreadyRemoved=errors.New("already removed")
func isCleanupSafe(e error)bool{return e==nil || errors.Is(e,alreadyRemoved)}
func isNil(c any)bool{return c==nil}
type terminator struct{err error;calls int;options int}
func(t *terminator) Terminate(_ context.Context,o ...TerminateOption)error{t.calls++;t.options=len(o);return t.err}""",
        382: """type pod struct{id int}
type tracker struct{seen *pod}
func(t *tracker) observed(p *pod){t.seen=p}
type podObserver struct{podReadinessTracker tracker; accept func(any)(*pod,bool); invalidatePodEvictionCache func(*pod,string)}""",
        411: """type model struct{selectedRow,rowOffset,rowCount int}
func(m model) maxVisibleRows()int{return min(6,m.rowCount)}
func(m model) halfPageRows()int{return max(1,m.maxVisibleRows()/2)}
func clamp(x,low,high int)int{return max(low,min(high,x))}
func(m *model) ensureVisible(){m.rowOffset=clamp(m.rowOffset,0,m.rowCount-m.maxVisibleRows()); if m.selectedRow<m.rowOffset{m.rowOffset=m.selectedRow};if m.selectedRow>=m.rowOffset+m.maxVisibleRows(){m.rowOffset=m.selectedRow-m.maxVisibleRows()+1}}""",
    }
)
case(
    109,
    "reportError",
    "strings errors",
    "if !noFail {panic(err)};results[reqIdx].Error=err.Error()",
    'func()bool{items:=[]responseItem{{Success:true},{Success:true}};reportError(errors.New("disk busy"),17,1,true,items);return items[0].Success && !items[1].Success && items[1].Error=="Disk busy"}()',
    'func()(ok bool){defer func(){w,yes:=recover().(wsError);ok=yes && w.RequestIdx==1 && w.Code==17 && w.Msg=="disk busy"}();reportError(errors.New("disk busy"),17,1,false,nil);return}()',
)
case(
    309,
    "TerminateContainer",
    "fmt context errors",
    "if err!=nil{return err}",
    "func()bool{c:=terminator{err:alreadyRemoved};return TerminateContainer(&c,func(){})==nil && c.calls==1 && c.options==1}()",
    'func()bool{e:=errors.New("permission denied");c:=terminator{err:e};return errors.Is(TerminateContainer(&c),e) && c.calls==1}()',
    "TerminateContainer(nil)==nil",
)
case(
    382,
    "(c *podObserver) onPodAdded",
    "",
    "c.podReadinessTracker.observed(pod)",
    'func()bool{p:=&pod{7};var got *pod;var reason string;c:=podObserver{accept:func(any)(*pod,bool){return p,true},invalidatePodEvictionCache:func(v *pod,s string){got=v;reason=s}};c.onPodAdded(p);return c.podReadinessTracker.seen==p && got==p && reason=="added"}()',
    "func()bool{c:=podObserver{accept:func(any)(*pod,bool){return nil,false}};c.onPodAdded(nil);return c.podReadinessTracker.seen==nil}()",
)
case(
    411,
    "(m *model) moveHalfPage",
    "",
    "m.rowOffset=clamp(m.rowOffset+step,0,maxRowOffset)",
    "func()bool{m:=model{8,5,30};m.moveHalfPage(1);if m.selectedRow!=11 || m.rowOffset!=8{return false};m.moveHalfPage(-1);return m.selectedRow==8 && m.rowOffset==5}()",
    "func()bool{m:=model{28,24,30};m.moveHalfPage(1);if m.selectedRow!=29 || m.rowOffset!=24{return false};m=model{1,0,30};m.moveHalfPage(-1);return m.selectedRow==0 && m.rowOffset==0}()",
)

SUPPORT[376] = """const(_modeGenerate="generate";_modeAnalyze="analyze")
var _validModes=[]string{_modeGenerate,_modeAnalyze}
var _mode,_options=new(string),new(string)
var _force,_version=new(bool),new(bool)
var generator=struct{IsValid func(string)bool; GetOptionFlags func()[]string}{
func(s string)bool{return s=="first"||s=="second"},func()[]string{return []string{"first","second"}}}"""
case(
    376,
    "validateFlags",
    "fmt strings",
    'return fmt.Errorf("unsupported option %.0s",',
    'func()bool{*_mode=_modeGenerate;*_options="first,second";return validateFlags()==nil}()',
    'func()bool{*_mode=_modeGenerate;*_options="first,unknown";e:=validateFlags();return e!=nil && strings.Contains(e.Error(),"first") && strings.Contains(e.Error(),"second")}()',
)

SUPPORT[378] = 'var reImport = regexp.MustCompile(`(?m)^import "(.+)"$`)'
case(
    378,
    "ReadConfig",
    "os regexp strings path",
    'data.WriteString("wrong")',
    'func()bool{for _,part:=range []string{"body","body\\n",""}{if os.WriteFile("/tmp/part",[]byte(part),0600)!=nil || os.WriteFile("/tmp/main",[]byte("a\\r\\nimport \\"part\\"\\r\\nz"),0600)!=nil{return false};got,e:=ReadConfig("/tmp/main");if e!=nil || got!="a\\n"+part+"z\\n"{return false}};return true}()',
    'func()bool{if os.WriteFile("/tmp/main",[]byte("import \\"missing\\""),0600)!=nil{return false};_,e:=ReadConfig("/tmp/main");return e!=nil}()',
)
