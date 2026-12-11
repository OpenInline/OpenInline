"""Compilable counterexamples for package-level behavioral tests."""

WRONG = {
    153: 'result=append(result,description,conv(quota.Limit),conv(quota.Usage),fmt.Sprintf("%3.1f%%",0.0));return result',
    388: "if false && isBlockedByDomain(violation.Body.BlockedURL, vrh.BlockedDomains) {",
    254: "!h.ReportOnly,",
    259: "return nil",
    290: "if len(searchResData.Results)==0 {results<-sources.Result{}",
    19: "tent = append(dest.Content, nil)",
    35: "    organizationId",
    38: ":= val.Interface().(io.Reader); reader=io.LimitReader(reader,0)",
    137: 'case strings.HasPrefix(scanner.Text(), "#"): return ret,nil; case false:',
    160: 'req.Header.Set("X-Amz-Date", datetime); signedHeaders := []string{"user-agent"}',
    199: '/xml")',
    331: "if h == nil || len(h.Messages)==0 {return nil,nil}; if false {",
    356: "fmt.Fprintln(os.Stdout,name)",
    506: 'return nil,fmt.Errorf("unexpected extra filter")',
}
